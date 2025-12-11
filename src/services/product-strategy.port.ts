import { Product } from "@/db/schema.js";

export interface IProductStrategy {
    processOrder(p: Product): Promise<void>;
}