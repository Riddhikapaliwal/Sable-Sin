import pg from 'pg';

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is missing');
}

const url = new URL(process.env.DATABASE_URL);

console.log('Hostname:', url.hostname);
console.log('Database:', url.pathname);

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 10000
});

try {
    const result = await pool.query(`
        SELECT table_schema, table_name
        FROM information_schema.tables
        WHERE table_schema = 'public'
        ORDER BY table_name
    `);

    console.log('Database connected successfully!');
    console.table(result.rows);

    const products = await pool.query(
        'SELECT id, price FROM public.products'
    );

    console.log('Total products:', products.rowCount);
    console.table(products.rows);

} catch (error) {
    console.error('Database error:', error.message);
} finally {
    await pool.end();
}