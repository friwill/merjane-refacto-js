import { Product, products } from "@/db/schema.js";
import { IProductStrategy } from "../product-strategy.port.js";
import { Database } from "@/db/type.js";
import { NotificationService } from "../impl/notification.service.js";
import { eq } from "drizzle-orm";

export class SeasonalProductStrategy implements IProductStrategy {
    constructor(private readonly db: Database, private readonly ns: NotificationService) {}

    async processOrder(p: Product): Promise<void> {
        const currentDate = new Date();
        if (currentDate > p.seasonStartDate! && currentDate < p.seasonEndDate! && p.available > 0) {
            p.available -= 1;
            await this.db.update(products).set(p).where(eq(products.id, p.id));
        } else {
            const d = 1000 * 60 * 60 * 24;
            if (new Date(currentDate.getTime() + (p.leadTime * d)) > p.seasonEndDate!) {
                this.ns.sendOutOfStockNotification(p.name);
                p.available = 0;
                await this.db.update(products).set(p).where(eq(products.id, p.id));
            } else if (p.seasonStartDate! > currentDate) {
                this.ns.sendOutOfStockNotification(p.name);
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

}