import {
	describe, it, expect, beforeEach,
	afterEach,
} from 'vitest';
import {mockDeep, type DeepMockProxy} from 'vitest-mock-extended';
import {type INotificationService} from '../notifications.port.js';
import {createDatabaseMock, cleanUp} from '../../utils/test-utils/database-tools.ts.js';
import {ProductService} from './product.service.js';
import {products, type Product} from '@/db/schema.js';
import {type Database} from '@/db/type.js';

describe('ProductService Tests', () => {
	let notificationServiceMock: DeepMockProxy<INotificationService>;
	let productService: ProductService;
	let databaseMock: Database;
	let databaseName: string;

	beforeEach(async () => {
		({databaseMock, databaseName} = await createDatabaseMock());
		notificationServiceMock = mockDeep<INotificationService>();
		productService = new ProductService({
			ns: notificationServiceMock,
			db: databaseMock,
		});
	});

	afterEach(async () => cleanUp(databaseName));

	it('should handle delay notification correctly', async () => {
		// GIVEN
		const product: Product = {
			id: 1,
			leadTime: 15,
			available: 0,
			type: 'NORMAL',
			name: 'RJ45 Cable',
			expiryDate: null,
			seasonStartDate: null,
			seasonEndDate: null,
		};
		await databaseMock.insert(products).values(product);

		// WHEN
		await productService.notifyDelay(product.leadTime, product);

		// THEN
		expect(product.available).toBe(0);
		expect(product.leadTime).toBe(15);
		expect(notificationServiceMock.sendDelayNotification).toHaveBeenCalledWith(product.leadTime, product.name);
		const result = await databaseMock.query.products.findFirst({
			where: (product, {eq}) => eq(product.id, product.id),
		});
		expect(result).toEqual(product);
	});

	describe('Should handle Seasonal product', () => {
		const d = 24 * 60 * 60 * 1000;
		it('Delay exceeds season end', async () => {
			// GIVEN
			const product: Product = {
				id: 1,
				leadTime: 70,
				available: 0,
				type: 'SEASONAL',
				name: 'HP Laptop',
				expiryDate: null,
				seasonStartDate: new Date(),
				seasonEndDate: new Date(Date.now() + (60 * d)),
			};
			await databaseMock.insert(products).values(product);

			// WHEN
			await productService.handleSeasonalProduct(product);

			// THEN
			expect(product.available).toBe(0);
			expect(notificationServiceMock.sendDelayNotification).not.toHaveBeenCalledWith(product.leadTime, product.name);
			expect(notificationServiceMock.sendOutOfStockNotification).toHaveBeenCalledWith(product.name);
			const result = await databaseMock.query.products.findFirst({
				where: (product, {eq}) => eq(product.id, product.id),
			});
			expect(result).toEqual(product);
		});

		it('Season not started yet', async () => {
			// GIVEN
			const product: Product = {
				id: 1,
				leadTime: 30,
				available: 0,
				type: 'SEASONAL',
				name: 'HP Laptop',
				expiryDate: null,
				seasonStartDate: new Date(Date.now() + (2 * d)),
				seasonEndDate: new Date(Date.now() + (60 * d)),
			};
			await databaseMock.insert(products).values(product);

			// WHEN
			await productService.handleSeasonalProduct(product);

			// THEN
			expect(product.available).toBe(0);
			expect(notificationServiceMock.sendDelayNotification).not.toHaveBeenCalledWith(product.leadTime, product.name);
			expect(notificationServiceMock.sendOutOfStockNotification).toHaveBeenCalledWith(product.name);
			const result = await databaseMock.query.products.findFirst({
				where: (product, {eq}) => eq(product.id, product.id),
			});
			expect(result).toEqual(product);
		});

		it('Notify clients about delay', async () => {
			// GIVEN
			const product: Product = {
				id: 1,
				leadTime: 30,
				available: 0,
				type: 'SEASONAL',
				name: 'HP Laptop',
				expiryDate: null,
				seasonStartDate: new Date(Date.now() - (1 * d)),
				seasonEndDate: new Date(Date.now() + (60 * d)),
			};
			await databaseMock.insert(products).values(product);

			// WHEN
			await productService.handleSeasonalProduct(product);

			// THEN
			expect(product.available).toBe(0);
			expect(notificationServiceMock.sendDelayNotification).toHaveBeenCalledWith(product.leadTime, product.name);
			expect(notificationServiceMock.sendOutOfStockNotification).not.toHaveBeenCalledWith(product.name);
			const result = await databaseMock.query.products.findFirst({
				where: (product, {eq}) => eq(product.id, product.id),
			});
			expect(result).toEqual(product);
		});
	})
	
	describe('Should handle Expirable product', () => {
		const d = 24 * 60 * 60 * 1000;
		it('Product date not expired', async () => {
			// GIVEN
			const product: Product = {
				id: 1,
				leadTime: 10,
				available: 100,
				type: 'EXPIRABLE',
				name: 'Water',
				expiryDate: new Date(Date.now() + (30 * d)),
				seasonStartDate: null,
				seasonEndDate: null,
			};
			await databaseMock.insert(products).values(product);

			// WHEN
			await productService.handleExpiredProduct(product);

			// THEN
			expect(product.available).toBe(99);
			expect(notificationServiceMock.sendExpirationNotification).not.toHaveBeenCalledWith(product.name, product.expiryDate);
			const result = await databaseMock.query.products.findFirst({
				where: (product, {eq}) => eq(product.id, product.id),
			});
			expect(result).toEqual({ ...product, available: 99});
		})

		it('Product date expired', async () => {
			// GIVEN
			const product: Product = {
				id: 1,
				leadTime: 10,
				available: 100,
				type: 'EXPIRABLE',
				name: 'Water',
				expiryDate: new Date(Date.now() - (2 * d)),
				seasonStartDate: null,
				seasonEndDate: null,
			};
			await databaseMock.insert(products).values(product);

			// WHEN
			await productService.handleExpiredProduct(product);

			// THEN
			expect(product.available).toBe(0);
			expect(notificationServiceMock.sendExpirationNotification).toHaveBeenCalledWith(product.name, product.expiryDate);
			const result = await databaseMock.query.products.findFirst({
				where: (product, {eq}) => eq(product.id, product.id),
			});
			expect(result).toEqual({ ...product, available: 0});
		})

		it('Product not available', async () => {
			// GIVEN
			const product: Product = {
				id: 1,
				leadTime: 10,
				available: 0,
				type: 'EXPIRABLE',
				name: 'Water',
				expiryDate: new Date(Date.now() - (2 * d)),
				seasonStartDate: null,
				seasonEndDate: null,
			};
			await databaseMock.insert(products).values(product);

			// WHEN
			await productService.handleExpiredProduct(product);

			// THEN
			expect(product.available).toBe(0);
			expect(notificationServiceMock.sendExpirationNotification).toHaveBeenCalledWith(product.name, product.expiryDate);
			const result = await databaseMock.query.products.findFirst({
				where: (product, {eq}) => eq(product.id, product.id),
			});
			expect(result).toEqual(product);
		})
	})
});

