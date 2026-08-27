import Link from "next/link";
export default function CheckoutCancelledPage(){return <main className="shell page-wrap stripe-return-page"><h1>Payment was not completed</h1><p>Your cart and custom design are still available.</p><div><Link className="button button-dark" href="/checkout">Return to checkout</Link><Link className="text-link" href="/cart">Return to cart</Link></div></main>;}
