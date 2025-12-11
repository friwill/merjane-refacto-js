import {
	describe, it, expect, beforeEach,
	afterEach,
} from 'vitest';
import {type FastifyInstance} from 'fastify';
import supertest from 'supertest';
import {eq} from 'drizzle-orm';
import {type DeepMockProxy, mockDeep} from 'vitest-mock-extended';
import {asValue} from 'awilix';
import {type INotificationService} from '@/services/notifications.port.js';
import {
	type ProductInsert,
	products,
	orders,
	ordersToProducts,
} from '@/db/schema.js';
import {type Database} from '@/db/type.js';
import {buildFastify} from '@/fastify.js';

describe('MyController Integration Tests', () => {
	let fastify: FastifyInstance;
	let database: Database;
	let notificationServiceMock: DeepMockProxy<INotificationService>;
	const allProducts = createProducts();

	beforeEach(async () => {
		notificationServiceMock = mockDeep<INotificationService>();

		fastify = await buildFastify();
		fastify.diContainer.register({
			ns: asValue(notificationServiceMock as INotificationService),
		});
		await fastify.ready();
		database = fastify.database;
	});
	afterEach(async () => {
		await fastify.close();
	});

	it('ProcessOrderShouldReturn', async () => {
		const client = supertest(fastify.server);
		const orderId = await database.transaction(async tx => {
			const productList = await tx.insert(products).values(allProducts).returning({productId: products.id});
			const [order] = await tx.insert(orders).values([{}]).returning({orderId: orders.id});
			await tx.insert(ordersToProducts).values(productList.map(p => ({orderId: order!.orderId, productId: p.productId})));
			return order!.orderId;
		});

		await client.post(`/orders/${orderId}/processOrder`).expect(200).expect('Content-Type', /application\/json/);

		const resultOrder = await database.query.orders.findFirst({where: eq(orders.id, orderId)});
		expect(resultOrder!.id).toBe(orderId);
	});

	describe("Normal products", () => {
		it('Should decrease availability', async() => {
			const client = supertest(fastify.server);
			const product = allProducts[0]!;

			const orderId = await database.transaction(async tx => {
				const productList = await tx.insert(products).values([product]).returning({productId: products.id});
				const [order] = await tx.insert(orders).values([{}]).returning({orderId: orders.id});
				await tx.insert(ordersToProducts).values(productList.map(p => ({orderId: order!.orderId, productId: p.productId})));
				return order!.orderId;
			});

			await client.post(`/orders/${orderId}/processOrder`).expect(200).expect('Content-Type', /application\/json/);

			const orderProduct = await database.query.ordersToProducts.findFirst({
				where: eq(ordersToProducts.orderId, orderId)
			})

			const updatedProduct = await database.query.products.findFirst({
				where: eq(products.id, orderProduct?.productId!)
			});

			expect(updatedProduct?.available).toBe(29)
		})

		it('Should send delay notification', async() => {
			const client = supertest(fastify.server);
			const product = allProducts[1]!;

			const orderId = await database.transaction(async tx => {
				const productList = await tx.insert(products).values([product]).returning({productId: products.id});
				const [order] = await tx.insert(orders).values([{}]).returning({orderId: orders.id});
				await tx.insert(ordersToProducts).values(productList.map(p => ({orderId: order!.orderId, productId: p.productId})));
				return order!.orderId;
			});

			await client.post(`/orders/${orderId}/processOrder`).expect(200).expect('Content-Type', /application\/json/);

			const orderProduct = await database.query.ordersToProducts.findFirst({
				where: eq(ordersToProducts.orderId, orderId)
			})

			const updatedProduct = await database.query.products.findFirst({
				where: eq(products.id, orderProduct?.productId!)
			});

			expect(notificationServiceMock.sendDelayNotification).toHaveBeenCalledWith(updatedProduct?.leadTime, updatedProduct?.name)
		})
	});

	describe("Seasonal products", () => {
		it('Should decrease availability if we are in season and product is available', async() => {
			const client = supertest(fastify.server);
			const product = allProducts[4]!;

			const orderId = await database.transaction(async tx => {
				const productList = await tx.insert(products).values([product]).returning({productId: products.id});
				const [order] = await tx.insert(orders).values([{}]).returning({orderId: orders.id});
				await tx.insert(ordersToProducts).values(productList.map(p => ({orderId: order!.orderId, productId: p.productId})));
				return order!.orderId;
			});

			await client.post(`/orders/${orderId}/processOrder`).expect(200).expect('Content-Type', /application\/json/);

			const orderProduct = await database.query.ordersToProducts.findFirst({
				where: eq(ordersToProducts.orderId, orderId)
			})

			const updatedProduct = await database.query.products.findFirst({
				where: eq(products.id, orderProduct?.productId!)
			});

			expect(updatedProduct?.available).toBe(29)
		})

		it('Should send out of stock notification if season has not started yet', async() => {
			const client = supertest(fastify.server);
			const product = allProducts[5]!;

			const orderId = await database.transaction(async tx => {
				const productList = await tx.insert(products).values([product]).returning({productId: products.id});
				const [order] = await tx.insert(orders).values([{}]).returning({orderId: orders.id});
				await tx.insert(ordersToProducts).values(productList.map(p => ({orderId: order!.orderId, productId: p.productId})));
				return order!.orderId;
			});

			await client.post(`/orders/${orderId}/processOrder`).expect(200).expect('Content-Type', /application\/json/);

			const orderProduct = await database.query.ordersToProducts.findFirst({
				where: eq(ordersToProducts.orderId, orderId)
			})

			const updatedProduct = await database.query.products.findFirst({
				where: eq(products.id, orderProduct?.productId!)
			});

			expect(notificationServiceMock.sendOutOfStockNotification).toHaveBeenCalledWith(updatedProduct?.name)
		});

		it('Should send out of stock notification if we are in season, product is not available and delay exceeds end of season', async() => {
			const client = supertest(fastify.server);
			const product = {
				...allProducts[4]!,
				leadTime: 100,
				available: 0
			};

			const orderId = await database.transaction(async tx => {
				const productList = await tx.insert(products).values([product]).returning({productId: products.id});
				const [order] = await tx.insert(orders).values([{}]).returning({orderId: orders.id});
				await tx.insert(ordersToProducts).values(productList.map(p => ({orderId: order!.orderId, productId: p.productId})));
				return order!.orderId;
			});

			await client.post(`/orders/${orderId}/processOrder`).expect(200).expect('Content-Type', /application\/json/);

			const orderProduct = await database.query.ordersToProducts.findFirst({
				where: eq(ordersToProducts.orderId, orderId)
			})

			const updatedProduct = await database.query.products.findFirst({
				where: eq(products.id, orderProduct?.productId!)
			});

			expect(notificationServiceMock.sendOutOfStockNotification).toHaveBeenCalledWith(updatedProduct?.name)
			expect(updatedProduct?.available).toBe(0)
		});

		it('Should send out of stock notification if season has not started yet, product is available but delay exceeds end of season', async() => {
			const client = supertest(fastify.server);
			const d = 24 * 60 * 60 * 1000;
			const product = {
				...allProducts[4]!,
				leadTime: 100,
				available: 100,
				seasonStartDate: new Date(Date.now() + (2 * d))
			};

			const orderId = await database.transaction(async tx => {
				const productList = await tx.insert(products).values([product]).returning({productId: products.id});
				const [order] = await tx.insert(orders).values([{}]).returning({orderId: orders.id});
				await tx.insert(ordersToProducts).values(productList.map(p => ({orderId: order!.orderId, productId: p.productId})));
				return order!.orderId;
			});

			await client.post(`/orders/${orderId}/processOrder`).expect(200).expect('Content-Type', /application\/json/);

			const orderProduct = await database.query.ordersToProducts.findFirst({
				where: eq(ordersToProducts.orderId, orderId)
			})

			const updatedProduct = await database.query.products.findFirst({
				where: eq(products.id, orderProduct?.productId!)
			});

			expect(notificationServiceMock.sendOutOfStockNotification).toHaveBeenCalledWith(updatedProduct?.name)
			expect(updatedProduct?.available).toBe(0)
		});

		it('Should send delay notification if we are in season but product is not available', async() => {
			const client = supertest(fastify.server);
			const product = {
				...allProducts[4]!,
				available: 0
			};

			const orderId = await database.transaction(async tx => {
				const productList = await tx.insert(products).values([product]).returning({productId: products.id});
				const [order] = await tx.insert(orders).values([{}]).returning({orderId: orders.id});
				await tx.insert(ordersToProducts).values(productList.map(p => ({orderId: order!.orderId, productId: p.productId})));
				return order!.orderId;
			});

			await client.post(`/orders/${orderId}/processOrder`).expect(200).expect('Content-Type', /application\/json/);

			const orderProduct = await database.query.ordersToProducts.findFirst({
				where: eq(ordersToProducts.orderId, orderId)
			})

			const updatedProduct = await database.query.products.findFirst({
				where: eq(products.id, orderProduct?.productId!)
			});

			expect(notificationServiceMock.sendDelayNotification).toHaveBeenCalledWith(updatedProduct?.leadTime, updatedProduct?.name)
		})

	})

	describe("Expirable product", () => {
		it("Should decrease availability if product is available and not expired", async () => {
			const client = supertest(fastify.server);
			const product = allProducts[2]!;

			const orderId = await database.transaction(async tx => {
				const productList = await tx.insert(products).values([product]).returning({productId: products.id});
				const [order] = await tx.insert(orders).values([{}]).returning({orderId: orders.id});
				await tx.insert(ordersToProducts).values(productList.map(p => ({orderId: order!.orderId, productId: p.productId})));
				return order!.orderId;
			});

			await client.post(`/orders/${orderId}/processOrder`).expect(200).expect('Content-Type', /application\/json/);

			const orderProduct = await database.query.ordersToProducts.findFirst({
				where: eq(ordersToProducts.orderId, orderId)
			})

			const updatedProduct = await database.query.products.findFirst({
				where: eq(products.id, orderProduct?.productId!)
			});

			expect(updatedProduct?.available).toBe(product.available - 1)
		})

		it("Should send expiration notification if product is not available", async () => {
			const client = supertest(fastify.server);
			const product = {
				...allProducts[2]!,
				available: 0
			};

			const orderId = await database.transaction(async tx => {
				const productList = await tx.insert(products).values([product]).returning({productId: products.id});
				const [order] = await tx.insert(orders).values([{}]).returning({orderId: orders.id});
				await tx.insert(ordersToProducts).values(productList.map(p => ({orderId: order!.orderId, productId: p.productId})));
				return order!.orderId;
			});

			await client.post(`/orders/${orderId}/processOrder`).expect(200).expect('Content-Type', /application\/json/);

			expect(notificationServiceMock.sendExpirationNotification).toHaveBeenCalledWith(product?.name, product.expiryDate!)
		})

		it("Should send expiration notification if product date is expired", async () => {
			const client = supertest(fastify.server);
			const product = allProducts[3]!;

			const orderId = await database.transaction(async tx => {
				const productList = await tx.insert(products).values([product]).returning({productId: products.id});
				const [order] = await tx.insert(orders).values([{}]).returning({orderId: orders.id});
				await tx.insert(ordersToProducts).values(productList.map(p => ({orderId: order!.orderId, productId: p.productId})));
				return order!.orderId;
			});

			await client.post(`/orders/${orderId}/processOrder`).expect(200).expect('Content-Type', /application\/json/);

			expect(notificationServiceMock.sendExpirationNotification).toHaveBeenCalledWith(product?.name, product.expiryDate!)
		})
	})

	function createProducts(): ProductInsert[] {
		const d = 24 * 60 * 60 * 1000;
		return [
			{
				leadTime: 15, available: 30, type: 'NORMAL', name: 'USB Cable',
			},
			{
				leadTime: 10, available: 0, type: 'NORMAL', name: 'USB Dongle',
			},
			{
				leadTime: 15, available: 30, type: 'EXPIRABLE', name: 'Butter', expiryDate: new Date(Date.now() + (26 * d)),
			},
			{
				leadTime: 90, available: 6, type: 'EXPIRABLE', name: 'Milk', expiryDate: new Date(Date.now() - (2 * d)),
			},
			{
				leadTime: 15, available: 30, type: 'SEASONAL', name: 'Watermelon', seasonStartDate: new Date(Date.now() - (2 * d)), seasonEndDate: new Date(Date.now() + (58 * d)),
			},
			{
				leadTime: 15, available: 30, type: 'SEASONAL', name: 'Grapes', seasonStartDate: new Date(Date.now() + (180 * d)), seasonEndDate: new Date(Date.now() + (240 * d)),
			},
		];
	}
});
