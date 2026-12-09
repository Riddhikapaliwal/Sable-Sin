import pg from 'pg';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const pool = new pg.Pool({
    connectionString: process.env.DATABASE_URL
});

async function seedProducts() {
    try {
        const catalog = vm.runInNewContext(
            readFileSync(
                new URL('./public/catalog.js', import.meta.url),
                'utf8'
            ) + '\nproducts'
        );

        console.log('Products found:', catalog.length);

        for (const product of catalog) {
            await pool.query(
                `INSERT INTO public.products (id, data, price)
                 VALUES ($1, $2, $3)
                 ON CONFLICT (id) DO NOTHING`,
                [
                    product.id,
                    JSON.stringify(product),
                    product.price
                ]
            );

            console.log('Processed:', product.name);
        }

        const result = await pool.query(
            'SELECT id, price FROM public.products'
        );

        console.table(result.rows);

        console.log('Total products:', result.rowCount);
        console.log('Product seeding completed successfully!');

    } catch (error) {
        console.error('Seeding failed:', error.message);
        process.exitCode = 1;
    } finally {
        await pool.end();
    }
}

seedProducts();