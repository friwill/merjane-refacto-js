import { Product, products } from "@/db/schema.js";
import { IProductStrategy } from "../product-strategy.port.js";
import { Database } from "@/db/type.js";
import { NotificationService } from "../impl/notification.service.js";
import { eq } from "drizzle-orm";

export class NormalProductStrategy implements IProductStrategy {
    constructor(private readonly db: Database, private readonly ns: NotificationService) {}

    async processOrder(p: Product): Promise<void> {
        if (p.available > 0) {
                p.available -= 1;
                await this.db.update(products).set(p).where(eq(products.id, p.id));
            } else {
                const {leadTime} = p;
                if (leadTime > 0) {
                    p.leadTime = leadTime;
                    await this.db.update(products).set(p).where(eq(products.id, p.id));
                    this.ns.sendDelayNotification(leadTime, p.name);
                }
            }
    }

}