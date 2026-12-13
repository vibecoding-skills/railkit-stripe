import Link from "next/link";

export const metadata = {
  title: "Connect your Stripe account",
  description:
    "Create a Stripe account, make a restricted key, and link it to Tokentill so payments for your website settle to you.",
};

const SECTIONS = [
  { id: "who-needs-what", label: "Who needs what" },
  { id: "create-account", label: "1. Create a Stripe account" },
  { id: "india-exports", label: "2. Selling from India" },
  { id: "restricted-key", label: "3. Make a restricted key" },
  { id: "link", label: "4. Link it to Tokentill" },
  { id: "what-we-create", label: "What Tokentill sets up" },
  { id: "verify", label: "5. Check it works" },
  { id: "go-live", label: "6. Go live" },
  { id: "rotate", label: "Rotate or replace a key" },
  { id: "troubleshooting", label: "Troubleshooting" },
  { id: "coming-next", label: "Coming next" },
];

const PERMISSIONS: Array<[string, string, string]> = [
  ["Meters and Meter Events", "Write", "Create your usage meter and report every metered request"],
  ["Products and Prices", "Write", "Your credit packs, monthly plans and the metered price, in every currency"],
  ["Coupons and Promotion Codes", "Write", "Regional discounts, applied automatically at checkout"],
  ["Customers", "Write", "One Stripe customer per buyer, with their name and billing address"],
  ["Checkout Sessions", "Write", "The payment page buyers use for packs and plans"],
  ["PaymentIntents", "Write", "Auto top-up charges on a saved card"],
  ["PaymentMethods", "Write", "Read the saved card and keep its billing details for export payments"],
  ["Charges", "Read", "The card's issuing country, used for regional-discount abuse checks"],
  ["Subscriptions", "Write", "Monthly plans and metered overage"],
  ["Invoices", "Write", "Invoice previews and month-end invoices"],
  ["Credit Grants (billing credits)", "Write", "Paid, plan, trial and bonus credits, with expiry"],
  ["Billing Alerts", "Write", "A usage alert on your meter (optional)"],
  ["Customer Portal", "Write", "Lets buyers manage cards and invoices"],
  ["Webhook Endpoints", "Write", "Tokentill registers its own signed webhook in your account"],
  ["Test Clocks", "Write", "Sandbox only: jump a buyer to their next billing date"],
  ["Account", "Read", "Show your account name on the Stripe tab (optional)"],
];

function H2({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h2 id={id} className="scroll-mt-24 border-t border-zinc-200 pt-10 text-2xl font-semibold tracking-tight text-zinc-900">
      {children}
    </h2>
  );
}
function P({ children }: { children: React.ReactNode }) {
  return <p className="mt-3 leading-relaxed text-zinc-600">{children}</p>;
}
function C({ children }: { children: React.ReactNode }) {
  return <code className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[0.85em] text-zinc-800">{children}</code>;
}
function Steps({ items }: { items: React.ReactNode[] }) {
  return (
    <ol className="mt-4 space-y-2.5">
      {items.map((it, i) => (
        <li key={i} className="flex gap-3 text-zinc-700">
          <span className="mt-0.5 flex h-6 w-6 flex-none items-center justify-center rounded-full bg-indigo-600 text-xs font-semibold text-white">
            {i + 1}
          </span>
          <span className="leading-relaxed">{it}</span>
        </li>
      ))}
    </ol>
  );
}
function Note({ children }: { children: React.ReactNode }) {
  return <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-relaxed text-amber-900">{children}</div>;
}
const A = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className="font-medium text-indigo-600 hover:text-indigo-500">
    {children}
  </a>
);

export default function ConnectStripeGuide() {
  return (
    <div className="mx-auto grid max-w-6xl gap-12 px-5 py-14 lg:grid-cols-[220px_1fr]">
      <aside className="hidden lg:block">
        <nav aria-label="On this page" className="sticky top-24">
          <Link href="/docs" className="text-xs font-semibold uppercase tracking-wider text-zinc-400 hover:text-zinc-600">
            ← Documentation
          </Link>
          <ul className="mt-3 space-y-1.5 text-sm">
            {SECTIONS.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className="text-zinc-600 hover:text-zinc-900">
                  {s.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </aside>

      <article className="min-w-0 max-w-3xl">
        <p className="text-sm font-medium text-indigo-600">Guide · about 10 minutes</p>
        <h1 className="mt-2 text-4xl font-semibold tracking-tight text-zinc-900">Connect your Stripe account</h1>
        <P>
          Tokentill runs your billing on your own Stripe account, so payments, customers and invoices are yours and
          money settles straight to your bank. This guide takes you from no Stripe account to a website that takes
          payments, step by step.
        </P>

        <H2 id="who-needs-what">Who needs what</H2>
        <div className="mt-4 overflow-x-auto rounded-xl border border-zinc-200">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-zinc-500">
              <tr>
                <th className="px-4 py-2.5 font-medium">Who</th>
                <th className="px-4 py-2.5 font-medium">Stripe account?</th>
                <th className="px-4 py-2.5 font-medium">What they do</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 text-zinc-700">
              <tr>
                <td className="px-4 py-2.5 font-medium text-zinc-900">You (website owner)</td>
                <td className="px-4 py-2.5">Yes, to take real money</td>
                <td className="px-4 py-2.5">Create the account and give Tokentill a restricted key. This guide.</td>
              </tr>
              <tr>
                <td className="px-4 py-2.5 font-medium text-zinc-900">Your users (buyers)</td>
                <td className="px-4 py-2.5">No</td>
                <td className="px-4 py-2.5">Pay with a card on Stripe Checkout, in their own currency.</td>
              </tr>
              <tr>
                <td className="px-4 py-2.5 font-medium text-zinc-900">Tokentill</td>
                <td className="px-4 py-2.5">Its own test account</td>
                <td className="px-4 py-2.5">Used only if you skip connecting, so you can try everything with test cards.</td>
              </tr>
            </tbody>
          </table>
        </div>
        <P>
          Just exploring? Skip the key when you add a website. It runs on Tokentill&apos;s test account, and you can
          connect yours later, as long as the website has no customers yet.
        </P>

        <H2 id="create-account">1. Create a Stripe account</H2>
        <Steps
          items={[
            <>
              Go to <A href="https://dashboard.stripe.com/register">dashboard.stripe.com/register</A> and sign up with
              your email, name, country and a password.
            </>,
            <>Verify your email. Your account opens in a sandbox (test mode) right away, with no business checks.</>,
            <>
              You can build and test everything in the sandbox. To take real payments you&apos;ll activate the account
              later (<a href="#go-live" className="font-medium text-indigo-600">step 6</a>).
            </>,
          ]}
        />

        <H2 id="india-exports">2. Selling from India to customers abroad</H2>
        <P>
          If your Stripe account is registered in India and you sell to buyers in other countries, Stripe treats those
          payments as exports. When you activate your account:
        </P>
        <Steps
          items={[
            <>Register as a business (sole proprietorship, LLP or company); individual accounts can&apos;t export.</>,
            <>
              Tick <strong>I am exporting products to customers located outside India</strong> in the account
              application, and pick the transaction purpose code closest to software services.
            </>,
            <>
              Add an Importer Exporter Code (IEC) if you sell physical goods or want to accept international American
              Express cards. For software services it&apos;s usually optional.
            </>,
          ]}
        />
        <P>Tokentill already handles the rules that apply to every payment:</P>
        <ul className="mt-3 list-disc space-y-1.5 pl-6 text-zinc-600">
          <li>Collects each buyer&apos;s name and billing address, and describes the service on every payment.</li>
          <li>Charges buyers in India in INR (RBI rule); everyone else pays in their own currency.</li>
          <li>Doesn&apos;t offer auto top-up on INR, because saved-card charges on Indian cards need an RBI e-mandate.</li>
        </ul>
        <Note>
          Stripe Tax isn&apos;t available to India-based accounts, so Tokentill doesn&apos;t calculate VAT or sales tax
          for buyers abroad. Check your own tax obligations. Read Stripe&apos;s{" "}
          <A href="https://docs.stripe.com/india-accept-international-payments">guide to accepting international payments from India</A>.
        </Note>

        <H2 id="restricted-key">3. Make a restricted key for Tokentill</H2>
        <P>
          A restricted key can only do what you allow, so it&apos;s safer than your secret key. Stripe recommends one
          for every third-party tool. (A secret key <C>sk_…</C> also works, but gives full access.)
        </P>
        <Steps
          items={[
            <>
              In the Stripe Dashboard, open <strong>Developers → API keys</strong> (
              <A href="https://dashboard.stripe.com/test/apikeys">test mode link</A>).
            </>,
            <>
              Click <strong>Create restricted key</strong>, choose that you&apos;re giving it to another website, and
              name it &quot;Tokentill&quot;.
            </>,
            <>Set the permissions in the table below. Leave everything else at None.</>,
            <>
              Click <strong>Create key</strong> and copy it. It starts with <C>rk_test_</C> in the sandbox or{" "}
              <C>rk_live_</C> in live mode.
            </>,
          ]}
        />
        <div className="mt-5 overflow-x-auto rounded-xl border border-zinc-200">
          <table className="w-full min-w-[620px] text-left text-sm">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-zinc-500">
              <tr>
                <th className="px-4 py-2.5 font-medium">Resource</th>
                <th className="px-4 py-2.5 font-medium">Permission</th>
                <th className="px-4 py-2.5 font-medium">Why Tokentill needs it</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 text-zinc-700">
              {PERMISSIONS.map(([r, p, why]) => (
                <tr key={r}>
                  <td className="px-4 py-2.5 font-medium text-zinc-900">{r}</td>
                  <td className="px-4 py-2.5">{p}</td>
                  <td className="px-4 py-2.5">{why}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <P>
          Stripe groups some of these differently in the Dashboard. If a permission is missing, Tokentill shows
          Stripe&apos;s error naming it; edit the key and add it.
        </P>

        <H2 id="link">4. Link it to Tokentill</H2>
        <P>
          <strong>New website:</strong> in the dashboard, click <strong>Add website</strong>. On the last step choose{" "}
          <strong>My own Stripe account</strong>, paste the key and click <strong>Create website</strong>.
        </P>
        <P>
          <strong>Website you already added:</strong> open it, go to the <strong>Stripe</strong> tab, paste the key under{" "}
          <strong>Use your own Stripe account</strong> and click <strong>Use my Stripe account</strong>. This works while
          the website has no customers, because existing buyers&apos; Stripe records can&apos;t move between accounts.
        </P>
        <P>Tokentill then:</P>
        <ul className="mt-3 list-disc space-y-1.5 pl-6 text-zinc-600">
          <li>checks the key with Stripe and reads your account name;</li>
          <li>stores it encrypted (AES-256-GCM); it is never shown again, not even to you;</li>
          <li>creates your billing objects in your account (next section);</li>
          <li>registers a signed webhook in your account so purchases are credited even if a buyer closes the tab.</li>
        </ul>

        <H2 id="what-we-create">What Tokentill sets up in your account</H2>
        <ul className="mt-3 list-disc space-y-1.5 pl-6 text-zinc-600">
          <li>A <strong>Billing Meter</strong> that counts credits used.</li>
          <li>A <strong>Product</strong> with three <strong>pack prices</strong> in 11 currencies, at today&apos;s ECB exchange rates.</li>
          <li>A <strong>metered price</strong> for usage beyond credits, billed on monthly invoices.</li>
          <li>A <strong>coupon and promotion code</strong> for regional pricing (more regions are created on first use).</li>
          <li>A <strong>usage alert</strong> on the meter, where your account supports it.</li>
          <li>A <strong>webhook endpoint</strong> for checkout, invoice, refund and subscription events.</li>
        </ul>
        <P>
          They&apos;re normal Stripe objects, labelled <C>railkit_managed</C> in their metadata. If you stop using
          Tokentill, they stay in your account and keep working.
        </P>

        <H2 id="verify">5. Check it works</H2>
        <Steps
          items={[
            <>
              On the website&apos;s <strong>Stripe</strong> tab, the account card says <strong>Your account</strong>,
              shows the last 4 characters of your key and &quot;webhook registered&quot;.
            </>,
            <>
              Open your checkout page (<C>/p/your-site</C>), pick a pack and pay with the test card{" "}
              <C>4242 4242 4242 4242</C>, any future date and any CVC.
            </>,
            <>
              In your Stripe Dashboard, open <strong>Payments</strong>: the payment is there. Under{" "}
              <strong>Developers → Webhooks</strong>, the Tokentill endpoint shows a successful delivery.
            </>,
            <>Back in Tokentill, the buyer appears on the Customers tab with their credits.</>,
          ]}
        />

        <H2 id="go-live">6. Go live</H2>
        <Steps
          items={[
            <>
              In Stripe, click <strong>Activate payments</strong> and complete business verification and bank details
              (for India, the export options in step 2).
            </>,
            <>Create a live restricted key with the same permissions as your test key.</>,
            <>
              Add your website in Tokentill again with the live key (or connect it to a website that has no customers
              yet). Live and test objects are separate in Stripe, so Tokentill sets up fresh live ones.
            </>,
            <>Replace the test widget snippet on your site with the live website&apos;s snippet and secret key.</>,
          ]}
        />

        <H2 id="rotate">Rotate or replace a key</H2>
        <P>
          To rotate, roll or create a new key in Stripe, then paste it on the website&apos;s <strong>Stripe</strong> tab
          under <strong>Replace key</strong>. It must belong to the same Stripe account; nothing else changes. Then
          expire the old key in Stripe.
        </P>

        <H2 id="troubleshooting">Troubleshooting</H2>
        <dl className="mt-4 space-y-4 text-sm">
          {[
            ["“Paste a Stripe secret key … or restricted key”", "The key is incomplete or not a secret/restricted key. Publishable keys (pk_…) don't work."],
            ["“Stripe rejected this key”", "The key was rolled, expired or mistyped. Create a new one."],
            ["“This key can't use Stripe Billing”", "The restricted key is missing Billing permissions. Edit it using the table in step 3."],
            ["“Stripe refused: …”", "Stripe's own error, usually naming the missing permission. Add it to the key and try again."],
            ["“This website already has customers”", "Their Stripe records live in the current account. Add a new website to use a different account."],
            ["Webhook not registered", "Webhooks need Tokentill's public https address. Purchases are still credited when buyers return from Checkout."],
          ].map(([t, d]) => (
            <div key={t} className="rounded-lg border border-zinc-200 px-4 py-3">
              <dt className="font-medium text-zinc-900">{t}</dt>
              <dd className="mt-1 text-zinc-600">{d}</dd>
            </div>
          ))}
        </dl>

        <H2 id="coming-next">Coming next</H2>
        <P>
          A one-click <strong>Connect with Stripe</strong> button, so you sign in to Stripe and approve access instead of
          copying a key, and a Tokentill app in the Stripe App Marketplace that generates a key with exactly these
          permissions.
        </P>
        <div className="mt-10 flex flex-wrap gap-3">
          <Link href="/dashboard/new" className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700">
            Add a website
          </Link>
          <Link href="/docs" className="rounded-lg border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-900 hover:bg-zinc-50">
            Back to documentation
          </Link>
        </div>
      </article>
    </div>
  );
}
