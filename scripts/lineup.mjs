// Run against the Vite dev server on port 5182. Each job is set[:view][:pose][:query].
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const jobs = process.argv.slice(2);
if (!jobs.length) {
  console.error('Usage: node scripts/lineup.mjs brutes:front trolls:side:walk "trolls:three:focus=2&span=1.1"');
  process.exit(1);
}

function parseJob(job) {
  const [row, view = 'front', third = '', fourth = ''] = job.split(':');
  const pose = third.includes('=') ? 'idle' : third || 'idle';
  const extra = third.includes('=') ? third : fourth;
  const query = new URLSearchParams(extra);
  if (row.startsWith('hero=') || row.startsWith('mob=')) {
    const [key, value] = row.split('=');
    query.set(key, value);
  } else {
    query.set('set', row);
  }
  query.set('view', view);
  query.set('pose', pose);
  const name = [row, view, pose === 'idle' ? '' : pose, extra].filter(Boolean).join('-').replace(/[^a-zA-Z0-9_.-]+/g, '-');
  return { query, path: `test-results/lineup/${name}.png` };
}

mkdirSync('test-results/lineup', { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.PW_CHROMIUM || undefined,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  for (const job of jobs) {
    try {
      const { query, path } = parseJob(job);
      await page.goto(`http://localhost:5182/lineup.html?${query}`);
      await page.waitForFunction(() => window.ready || window.failed, null, { timeout: 90_000 });
      const error = await page.evaluate(() => window.failed);
      if (error) throw new Error(error);
      await page.screenshot({ path });
      console.log(path);
    } catch (error) {
      console.error(job, error.message);
      process.exitCode = 1;
    }
  }
} finally {
  await browser.close();
}
