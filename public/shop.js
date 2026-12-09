const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=n=>'₹'+Number(n).toLocaleString('en-IN');let me=null,items=[];const content=$('drawerContent');
async function api(path,method='GET',data){let r=await fetch('/api/'+path,{method,headers:{'Content-Type':'application/json'},...(data?{body:JSON.stringify(data)}:{})});let x=await r.json();if(!r.ok)throw Error(x.error);return x}
function open(html){$('drawer').classList.remove('hidden');content.innerHTML=html}function message(e){let el=$('msg');if(el)el.textContent=e.message||e}function update(){ $('bag').textContent='BAG ('+items.reduce((n,x)=>n+x.quantity,0)+')';$('account').textContent=me?'PROFILE':'ACCOUNT'}
async function init(){try{const [a,ps]=await Promise.all([api('me'),api('products')]);me=a.user;for(const p of ps){let local=products.find(x=>x.id===p.id);if(local)Object.assign(local,p)}if(me)items=await api('cart');update();choose(current)}catch(e){console.warn('Store API unavailable',e)}}
function account(register=false){if(me){open(`<span class="eyebrow">MEMBER / 001</span><h2>${esc(me.name)}</h2><p>${esc(me.email)}</p><button class="cta" id="history">ORDER HISTORY</button><button class="secondary" id="logout">SIGN OUT</button><p id="msg" class="error"></p>`);$('logout').onclick=async()=>{try{await api('logout','POST');me=null;items=[];update();account()}catch(e){message(e)}};$('history').onclick=history;return}open(`<span class="eyebrow">JOIN THE AFTER HOURS CLUB</span><h2>${register?'CREATE ACCOUNT':'SIGN IN'}</h2><form id="auth">${register?'<label>Name<input name="name" required maxlength="80" autocomplete="name"></label>':''}<label>Email<input name="email" type="email" required autocomplete="email"></label><label>Password<input name="password" type="password" minlength="8" required autocomplete="${register?'new-password':'current-password'}"></label><button class="cta">${register?'JOIN THE CLUB':'SIGN IN'}</button></form><button class="secondary" id="switch">${register?'Already a member? Sign in':'New here? Create account'}</button><p id="msg" class="error"></p>`);$('switch').onclick=()=>account(!register);$('auth').onsubmit=async e=>{e.preventDefault();try{me=(await api(register?'register':'login','POST',Object.fromEntries(new FormData(e.target)))).user;items=await api('cart');update();account()}catch(e){message(e)}}}
async function history(){open('<h2>YOUR ORDERS</h2><p id="msg">Loading…</p>');try{let orders=await api('orders');open('<h2>YOUR ORDERS</h2>'+(orders.length?orders.map(o=>`<div class="cartline">ORDER #${o.id}<p>${money(o.total)} · ${esc(o.status)}<br>${esc(o.created)} UTC</p></div>`).join(''):'<p>No orders yet.</p>')+'<button id="back">BACK TO ACCOUNT</button>');$('back').onclick=()=>account()}catch(e){message(e)}}
function detail(){let p=products[current],size='';open(`<span class="eyebrow">DESIGN FILE / ${esc(p.id.toUpperCase())}</span><h2>${esc(p.name)}</h2><p>${esc(p.desc)}</p><h3>${money(p.price)}</h3><div class="details-list"><b>FABRIC / CONSTRUCTION</b><br>${esc(p.fabric)}<br><b>FIT</b> / ${esc(p.fit)}<br><b>CARE</b> / ${esc(p.care)}<br>${esc(p.detail)}</div><p class="muted">Illustrative product specifications and price for the academic prototype; not verified manufacturer claims.</p><div class="sizes">${['S','M','L','XL'].map(s=>`<button data-size="${s}">${s}</button>`).join('')}</div><button class="cta" id="add">ADD TO BAG</button><p id="msg" class="error"></p>`);document.querySelectorAll('[data-size]').forEach(b=>b.onclick=()=>{size=b.dataset.size;document.querySelectorAll('[data-size]').forEach(x=>x.classList.toggle('on',x===b))});$('add').onclick=async()=>{if(!size)return message('Select a size first.');if(!me){account();return}try{let old=items.find(x=>x.product_id===p.id&&x.size===size);items=await api('cart','POST',{product_id:p.id,size,quantity:(old?.quantity||0)+1});update();bag()}catch(e){message(e)}}}
function bag(){if(!me){account();return}open('<span class="eyebrow">YOUR SELECTION</span><h2>YOUR BAG</h2>'+ (items.length?items.map((x,i)=>`<div class="cartline"><b>${esc(x.name)}</b><p>Size ${esc(x.size)} · ${money(x.price)} × ${x.quantity}</p><button data-change="${i}" data-delta="-1">−</button> <button data-change="${i}" data-delta="1">+</button></div>`).join('')+`<h3>Total ${money(items.reduce((n,x)=>n+x.quantity*x.price,0))}</h3><button class="cta" id="checkout">CHECKOUT</button>`:'<p>Your bag is empty.</p>')+'<p id="msg" class="error"></p>');document.querySelectorAll('[data-change]').forEach(b=>b.onclick=async()=>{let x=items[+b.dataset.change];try{items=await api('cart','POST',{product_id:x.product_id,size:x.size,quantity:x.quantity+ +b.dataset.delta});update();bag()}catch(e){message(e)}});if($('checkout'))$('checkout').onclick=checkout}
function checkout() {

    const total = items.reduce(
        (sum, item) => sum + item.quantity * item.price,
        0
    );

    open(`
        <span class="eyebrow">FINAL STEP / CHECKOUT</span>

        <h2>MAKE IT YOURS.</h2>

        <p>Secure checkout powered by Razorpay.</p>

        <div class="details-list">
            <b>ORDER SUMMARY</b>

            ${items.map(item => `
                <div class="cartline">
                    <b>${esc(item.name)}</b>
                    <p>
                        Size ${esc(item.size)}
                        · Quantity ${item.quantity}
                        · ${money(item.price * item.quantity)}
                    </p>
                </div>
            `).join('')}

            <h3>Total: ${money(total)}</h3>
        </div>

        <form id="order">

            <label>
                Delivery address

                <input
                    name="address"
                    required
                    minlength="10"
                    maxlength="500"
                    autocomplete="street-address"
                    placeholder="Enter your complete delivery address"
                >
            </label>

            <button class="cta" id="payButton">
                PAY ${money(total)}
            </button>

        </form>

        <p class="muted">
            Secure payment · Razorpay Test Mode
        </p>

        <p id="msg" class="error"></p>
    `);

    $('order').onsubmit = async e => {

        e.preventDefault();

        if (paymentInProgress) return;

        const address = new FormData(e.target)
            .get('address').trim();

        await initiatePayment(address);
    };
}$('account').onclick=()=>account();$('bag').onclick=bag;$('details').onclick=detail;$('close').onclick=()=>$('drawer').classList.add('hidden');const storeReady=init();

let paymentInProgress = false;

async function initiatePayment(address) {

    if (paymentInProgress) return;

    paymentInProgress = true;

    try {

        if (typeof window.Razorpay !== 'function') {
            throw new Error('Razorpay could not be loaded');
        }

        // 1. Create payment order through our backend
        const response = await fetch('/api/payment/create', {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ address })
        });

        const order = await response.json();

        if (!response.ok) {
            throw new Error(
                order.error || 'Unable to create payment order'
            );
        }

        // 2. Configure Razorpay checkout
        const options = {
            key: order.key_id,
            amount: order.amount,
            currency: order.currency,

            name: 'Sable & Sin',
            description: 'Premium Outerwear Collection',

            order_id: order.razorpay_order_id,

            prefill: {
                name: order.name,
                email: order.email
            },

            theme: {
                color: '#6554C0'
            },

            // 3. Verify payment through our backend
            handler: async function (paymentResponse) {

                try {

                    const verification = await fetch(
                        '/api/payment/verify',
                        {
                            method: 'POST',
                            credentials: 'same-origin',
                            headers: {
                                'Content-Type': 'application/json'
                            },
                            body: JSON.stringify(paymentResponse)
                        }
                    );

                    const result = await verification.json();

                    if (!verification.ok || !result.success) {
                        throw new Error(
                            result.error || 'Verification pending'
                        );
                    }

                 open(`
    <span class="eyebrow">TRANSACTION VERIFIED</span>

    <h2>YOU'RE IN.</h2>

    <h3>PAYMENT SUCCESSFUL.</h3>

    <p>
        Your payment has been securely verified.
    </p>

    <div class="details-list">
        <b>ORDER #${esc(result.order_id)}</b>

        <h3>${money(order.amount / 100)}</h3>

        <p>Payment status: PAID</p>

        <p>Welcome to Sable & Sin.</p>
    </div>

    <button class="cta" id="history">
        VIEW ORDER HISTORY
    </button>

    <button class="secondary" id="continueShopping">
        CONTINUE EXPLORING
    </button>
`);

$('history').onclick = history;

$('continueShopping').onclick = () => {
    $('drawer').classList.add('hidden');
};

                } catch (error) {

                    alert(
                        'Payment verification incomplete. ' +
                        'Do not pay again. ' +
                        error.message
                    );

                } finally {

                    paymentInProgress = false;

                }
            },

            modal: {
                ondismiss: function () {
                    paymentInProgress = false;
                }
            }
        };

        // 4. Initialize Razorpay
        const checkout = new window.Razorpay(options);

        // 5. Handle unsuccessful payments
        checkout.on('payment.failed', function (response) {

            alert(
                response.error.description ||
                'Payment failed'
            );

        });

        // 6. Open payment popup
        checkout.open();

    } catch (error) {

        paymentInProgress = false;
        alert(error.message);

    }
}