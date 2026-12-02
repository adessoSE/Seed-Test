const express = require('express');
const helmet = require('helmet');
const path = require('path');
const app = express();
app.disable('x-powered-by');
const ngPath = path.join(__dirname, 'dist/cucumber-frontend/browser');

const apiServer = process.env.API_SERVER || 'http://localhost:8080/api/v1';
// connect-src needs the origin only; a path in a CSP source would restrict to that prefix and break redirects.
const apiOrigin = new URL(apiServer).origin;

// CASE 1: security headers for every response, CSP tuned to what the Angular build needs.
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      // 'unsafe-inline' is required: report.component renders the backend-generated HTML report via
      // iframe.srcdoc, and a srcdoc document inherits this CSP, so its inline scripts would be blocked.
      // TODO: serve reports from a separate sandboxed route, then drop 'unsafe-inline' here.
      scriptSrc: ["'self'", "'unsafe-inline'"],
      // Angular Material and CDK set inline styles at runtime.
      styleSrc: ["'self'", "'unsafe-inline'"],
      // Fonts are bundled by the build; data: covers inlined icon fonts.
      fontSrc: ["'self'", 'data:'],
      // https: for GitHub avatar URLs, data:/blob: for report screenshots and html2canvas output.
      imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
      connectSrc: ["'self'", apiOrigin],
      frameAncestors: ["'self'"],
      // Plain-HTTP deployments (compose without reverse proxy) must keep working.
      upgradeInsecureRequests: null
    }
  }
}));

// Serve only the static files from the dist directory
app.use(express.static(ngPath));

app.get('/backendInfo', (_, res) => {
  res.json({
    url: apiServer,
    clientId: process.env.GITHUB_CLIENT_ID,
    version: process.env.VERSION || "",
    gecko_enabled: process.env.GECKO_ENABLED === 'true',
    chromium_enabled: (process.env.CHROMIUM_ENABLED ?? 'true') === 'true',
    edge_enabled: process.env.EDGE_ENABLED === 'true',
    webkit_enabled: process.env.WEBKIT_ENABLED === 'true',
    gecko_emulators: [],
    chromium_emulators: ["iPhone SE", "iPhone XR", "iPhone 12 Pro", "Pixel 3 XL", "Pixel 5", "Samsung Galaxy S8+", "Samsung Galaxy S20 Ultra", "iPad Air", "iPad Mini", "Surface Pro 7", "Surface Duo", "Galaxy Fold", "Samsung Galaxy A51/71", "Nest Hub Max", "Nest Hub", "iPhone 4", "iPhone 5/SE", "iPhone 6/7/8", "iPhone 6/7/8 Plus", "iPhone X", "BlackBerry Z30", "Nexus 4", "Nexus 5", "Nexus 5X", "Nexus 6", "Nexus 6P", "Pixel 2", "Pixel 2 XL", "Pixel 3", "Pixel 4", "LG Optimus L70", "Nokia N9", "Nokia Lumia 520", "Microsoft Lumia 550", "Microsoft Lumia 950", "Galaxy S III", "Galaxy S5", "Galaxy S8", "Galaxy S9+", "Galaxy Tab S4", "JioPhone 2", "Kindle Fire HDX", "iPad Mini", "iPad", "iPad Pro", "Blackberry PlayBook", "Nexus 10", "Nexus 7", "Galaxy Note 3", "Galaxy Note II", "Moto G4"],
    edge_emulators: ["iPhone SE", "iPhone XR", "iPhone 12 Pro", "Pixel 3 XL", "Pixel 5", "Samsung Galaxy S8+", "Samsung Galaxy S20 Ultra", "iPad Air", "iPad Mini", "Surface Pro 7", "Surface Duo", "Galaxy Fold", "Samsung Galaxy A51/71", "Nest Hub Max", "Nest Hub", "iPhone 4", "iPhone 5/SE", "iPhone 6/7/8", "iPhone 6/7/8 Plus", "iPhone X", "BlackBerry Z30", "Nexus 4", "Nexus 5", "Nexus 5X", "Nexus 6", "Nexus 6P", "Pixel 2", "Pixel 2 XL", "Pixel 3", "Pixel 4", "LG Optimus L70", "Nokia N9", "Nokia Lumia 520", "Microsoft Lumia 550", "Microsoft Lumia 950", "Galaxy S III", "Galaxy S5", "Galaxy S8", "Galaxy S9+", "Galaxy Tab S4", "JioPhone 2", "Kindle Fire HDX", "iPad Mini", "iPad", "iPad Pro", "Blackberry PlayBook", "Nexus 10", "Nexus 7", "Galaxy Note 3", "Galaxy Note II", "Moto G4"],
    playwright_emulators: [] // Later populated in api.service.ts
  });
});

// Express 5: wildcard catch-all requires named parameter
app.get('/{*path}', (_, res) => {
  res.sendFile('index.html', { root: ngPath });
});

// Start the app by listening on the default port
app.listen(process.env.PORT || 4200, function () {
  const port = this.address().port;
  console.log('App now running on port', port);
});
