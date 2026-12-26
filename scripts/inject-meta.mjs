import fs from 'node:fs';
const p = new URL('../dist/index.html', import.meta.url);
let html = fs.readFileSync(p, 'utf8');
const metas = `
<meta property="og:type" content="website" />
<meta property="og:site_name" content="Craig Flip Track" />
<meta property="og:url" content="https://craigfliptrack.online/" />
<meta property="og:title" content="Craig Flip Track — Find the flips worth it." />
<meta property="og:description" content="A Craigslist deal finder that scans 18 metros, matches listings to a 56-product resale catalog and ranks flips by estimated profit — with Google or email sign-in and a saved list." />
<meta property="og:image" content="https://craigfliptrack.online/og-icon.jpg" />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="1200" />
<meta property="og:image:alt" content="Craig Flip Track app icon — find the flips worth it" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="Craig Flip Track — Find the flips worth it." />
<meta name="twitter:description" content="A Craigslist deal finder that scans 18 metros, matches listings to a 56-product resale catalog and ranks flips by estimated profit." />
<meta name="twitter:image" content="https://craigfliptrack.online/og-icon.jpg" />
`;
html = html.replace(/<title>[^<]*<\/title>/, '<title>Craig Flip Track — Find the flips worth it.</title>');
if (!html.includes('og:image')) html = html.replace('</head>', metas + '</head>');
if (!html.includes('/_vercel/insights/script.js')) html = html.replace('</head>', '<script defer src="/_vercel/insights/script.js"></script>\n</head>');
if (!html.includes('yarbindustries.com/gtm.js')) html = html.replace(/<head([^>]*)>/i, '<head$1>\n<script async src="https://yarbindustries.com/gtm.js"></script>');
fs.writeFileSync(p, html);
console.log('injected Craig Flip Track OG meta');
