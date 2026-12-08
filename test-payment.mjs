import 'dotenv/config';
import Razorpay from 'razorpay';

const razorpay = new Razorpay({
    key_id: process.env.RAZORPAY_KEY_ID,
    key_secret: process.env.RAZORPAY_KEY_SECRET
});

async function testConnection() {
    try {
        const orders = await razorpay.orders.all({
            count: 1
        });

        console.log("Razorpay connected successfully!");
        console.log("Orders fetched:", orders.count);

    } catch (error) {
        console.error("Connection failed:");
        console.error(error.error?.description || error.message);
    }
}

testConnection();