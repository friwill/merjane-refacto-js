import { Product, products } from "@/db/schema.js";
import { IProductStrategy } from "../product-strategy.port.js";
import { Database } from "@/db/type.js";
import { NotificationService } from "../impl/notification.service.js";
import { eq } from "drizzle-orm";

export class ExpirableProductStrategy implements IProductStrategy {
    constructor(private readonly db: Database, private readonly ns: NotificationService) {}

    async processOrder(p: Product): Promise<void> {
        const currentDate = new Date();
        if (p.available > 0 && p.expiryDate! > currentDate) {
            p.available -= 1;
            await this.db.update(products).set(p).where(eq(products.id, p.id));
        } else {
            this.ns.sendExpirationNotification(p.name, p.expiryDate!);
            p.available = 0;
            await this.db.update(products).set(p).where(eq(products.id, p.id));
        }
    }

}