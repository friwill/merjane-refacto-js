import {type Cradle} from '@fastify/awilix';
import {type Product} from '@/db/schema.js';
import { IProductStrategy } from '../product-strategy.port.js';
import { NormalProductStrategy } from '../strategies/normal-product.js';
import { SeasonalProductStrategy } from '../strategies/seasonal-product.js';
import { ExpirableProductStrategy } from '../strategies/expirable-product.js';

export class ProductService {
	private productStrategies: Record<string, IProductStrategy>;

	public constructor({ns, db}: Pick<Cradle, 'ns' | 'db'>) {
		this.productStrategies = {
			'NORMAL': new NormalProductStrategy(db, ns),
			'SEASONAL': new SeasonalProductStrategy(db, ns),
			'EXPIRABLE': new ExpirableProductStrategy(db, ns)
		}
	}

	async processOrder(p: Product) {
		const strategy = this.productStrategies[p.type];

		if(!strategy) throw new Error('This strategy is not implemented');

		await strategy.processOrder(p);
	}

}
