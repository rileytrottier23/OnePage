import express, { type Request, Response, NextFunction } from "express";
import { clerkMiddleware } from "@clerk/express";
import { publishableKeyFromHost } from "@clerk/shared/keys";
import {
  CLERK_PROXY_PATH,
  clerkProxyMiddleware,
  getClerkProxyHost,
} from "./middlewares/clerkProxyMiddleware";
import { registerRoutes } from "./routes";
import { setupVite, serveStatic, log } from "./vite";
import { initSentry, captureServerError } from "./sentry";

initSentry();

const app = express();

// Baseline security headers. In production the policy also limits scripts:
// production runs on a Clerk development instance with no proxy
// (VITE_CLERK_PROXY_URL is unset), so clerk-js loads straight from that
// instance's Frontend API host. Clerk's bot protection loads
// Cloudflare Turnstile from challenges.cloudflare.com and Clerk's newer bot
// checks from *.protect.clerk.com (both listed in Clerk's CSP guide). Dev keeps
// the shorter policy because Vite injects inline scripts there.
const BASE_CSP = "frame-ancestors 'none'; object-src 'none'; base-uri 'self'";
const CLERK_BOT_CHECK_HOSTS = "https://challenges.cloudflare.com https://*.protect.clerk.com";
// shortcut: tied to the current Clerk instance; change it if the instance or proxy setup changes.
const CLERK_FRONTEND_API = "https://distinct-mink-4573.clerk.accounts.dev";
const PROD_CSP =
  `${BASE_CSP}; script-src 'self' ${CLERK_FRONTEND_API} ${CLERK_BOT_CHECK_HOSTS}; ` +
  `frame-src 'self' ${CLERK_BOT_CHECK_HOSTS}; worker-src 'self' blob:`;

app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "DENY");
  if (process.env.NODE_ENV === "production") {
    res.setHeader("Content-Security-Policy", PROD_CSP);
    res.setHeader("Strict-Transport-Security", "max-age=31536000");
  } else {
    res.setHeader("Content-Security-Policy", BASE_CSP);
  }
  next();
});

// Clerk proxy must be mounted BEFORE body parsers (streams raw bytes)
app.use(CLERK_PROXY_PATH, clerkProxyMiddleware());

app.use(express.json());
app.use(express.urlencoded({ extended: false }));

// Resolve publishable key from request host for custom-domain support
app.use(
  clerkMiddleware((req) => ({
    publishableKey: publishableKeyFromHost(
      getClerkProxyHost(req) ?? "",
      process.env.CLERK_PUBLISHABLE_KEY,
    ),
  })),
);

app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;
  res.on("finish", () => {
    const duration = Date.now() - start;
    if (path.startsWith("/api")) {
      // Method, path, status and timing only. Response bodies hold users'
      // tasks and emails, which shouldn't end up in the hosting logs.
      log(`${req.method} ${path} ${res.statusCode} in ${duration}ms`);
    }
  });

  next();
});

(async () => {
  try {
    // Import and test database connection
    const { testDatabaseConnection } = await import('./db');
    const dbConnected = await testDatabaseConnection();
    
    if (!dbConnected) {
      log('WARNING: Unable to connect to database. Application may not function correctly.');
    } else {
      log('Database connection successful.');
    }
  
    const server = await registerRoutes(app);

    app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
      const status = err.status || err.statusCode || 500;
      // Client errors (e.g. malformed JSON) keep their message; server errors
      // get a generic one so internal details never reach the browser.
      const message = status < 500 && err.message
        ? err.message
        : "Something went wrong. Please try again";

      console.error(`Error: ${err.stack || err.message || err}`);
      if (status >= 500) captureServerError(err);
      if (res.headersSent) return;
      res.status(status).json({ error: message });
    });

    // importantly only setup vite in development and after
    // setting up all the other routes so the catch-all route
    // doesn't interfere with the other routes
    if (app.get("env") === "development") {
      await setupVite(app, server);
    } else {
      serveStatic(app);
    }

    // Serve both the API and the client on one port. Reads PORT so the
    // platform's proxy can reach it (Railway assigns its own); 5000 is a
    // fallback for local dev only.
    const port = Number(process.env.PORT) || 5000;
    server.listen({
      port,
      host: "0.0.0.0",
      reusePort: true,
    }, () => {
      log(`serving on port ${port}`);
    });

    // Railway sends SIGTERM on redeploy and sleep. Exiting cleanly (code 0)
    // instead of dying on the signal stops npm from logging
    // "npm error signal SIGTERM" on every restart.
    process.once("SIGTERM", () => {
      server.close(() => process.exit(0));
      setTimeout(() => process.exit(0), 5000).unref();
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
})();
