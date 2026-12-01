export default function PopularExplorePage() {
  return (
    <main className="app-screen">
      <div className="mb-4 flex justify-start">
        <a
          href="/"
          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900 hover:underline dark:text-slate-400 dark:hover:text-slate-100"
        >
          ← Main
        </a>
      </div>
      <h1 className="large-title">GIFTer Pro</h1>
      <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">
        More smart gifting tools are on the way.
      </p>
      <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">
        GIFTer Pro will unlock deeper insights, better organization, and time saving features
        designed to make GIFTing easier, especially when you are buying for a lot of people.
      </p>
      <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">
        Here is what we are working on:
      </p>
      <div className="mt-3 space-y-2 text-sm text-slate-600 dark:text-slate-300">
        <div>📊 Smarter gift insights and trends</div>
        <div>🔍 Better discovery across popular gifts</div>
        <div>⭐ Tools to help you decide faster and stress less</div>
      </div>
      <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">
        This page is just a preview. Pro features are actively being built and will roll out soon.
      </p>
      <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">
        You are early, and that is a good thing.
      </p>
    </main>
  );
}
