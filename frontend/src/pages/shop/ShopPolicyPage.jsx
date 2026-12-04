import { POLICIES } from './content';

export default function ShopPolicyPage() {
  return (
    <main className="flex-1 max-w-6xl w-full mx-auto px-page-margin md:px-gutter-xl py-gutter-lg md:py-section flex flex-col gap-gutter-xl">
      <div className="flex flex-col gap-1 border-b border-shop-outline-variant pb-gutter-lg">
        <span className="font-mono text-[11px] text-shop-on-surface-variant uppercase">Customer Care</span>
        <h1 className="shop-headline text-shop-on-surface">Policies & Support</h1>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-12 gap-gutter-xl items-start">
        <div className="md:col-span-4">
          <article className="bg-shop-surface-low border border-shop-outline-variant rounded p-gutter-xl flex flex-col gap-gutter-md">
            <header className="flex items-start justify-between gap-gutter-sm">
              <div className="flex flex-col gap-0.5">
                <h2 className="shop-title text-[18px]">Need order or care help?</h2>
                <p className="text-[12px] text-shop-on-surface-variant">Mon–Fri, 9am–6pm PST</p>
              </div>
              <span className="px-2 py-0.5 rounded-sm bg-shop-surface-variant font-mono text-[11px] text-shop-on-surface-variant">&lt; 4 hrs</span>
            </header>
            <p className="text-[14px] leading-5 text-shop-on-surface-variant">
              Ask us about seasoning clay jebenas, custom mesob sizing, or wholesale spice orders for events.
            </p>
            <footer className="pt-gutter-sm">
              <a href="mailto:support@shutabug.com" className="inline-flex items-center justify-center px-5 py-2.5 rounded-full bg-shop-primary text-shop-on-primary shop-label text-[12px]">
                Email support
              </a>
            </footer>
          </article>
        </div>
        <section className="md:col-span-8 flex flex-col gap-gutter-md">
          <h2 className="font-headline text-[24px] leading-7">Store Policies</h2>
          <div className="bg-shop-surface-lowest border border-shop-outline-variant rounded divide-y divide-shop-outline-variant">
            {POLICIES.map((policy, index) => (
              <details key={policy.title} className="group" open={index === 0}>
                <summary className="flex items-center justify-between gap-4 p-gutter-lg cursor-pointer">
                  <span className="shop-title text-[15px]">{policy.title}</span>
                  <span className="material-symbols-outlined text-shop-on-surface-variant group-open:rotate-180">expand_more</span>
                </summary>
                <div className="px-gutter-lg pb-gutter-lg pt-1 text-[14px] leading-5 text-shop-on-surface-variant">
                  {policy.body}
                </div>
              </details>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
