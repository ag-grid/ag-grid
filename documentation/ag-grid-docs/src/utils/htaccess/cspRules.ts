/**
 * Single source of truth for the site's Content-Security-Policy
 *
 * Consumed by:
 *  - `scripts/csp/generate-csp.ts` to emit the policy string for inspection or
 *    hand-placing on a vhost.
 *  - `htaccessRules.ts` to emit the `Content-Security-Policy` header into the
 *    generated `.htaccess`.
 *
 * Keep this module free of Astro/Vite imports so it can be imported by a standalone
 * `tsx` script without pulling in the build graph (Node built-ins and plain-string
 * constants are fine — it is only ever imported build-side, never client-side).
 */
import { createHash } from 'node:crypto';

import {
    WEBSITE_MONITORING_GTM_START_SCRIPT,
    WEBSITE_MONITORING_GTM_STOP_SCRIPT,
} from '../../../../../external/ag-website-shared/src/components/website-monitoring/gtmTags';
import type { AcceptedCspViolation } from '../csp/cspViolationReport';
import {
    DARK_MODE_INIT_SCRIPT,
    KBD_PLATFORM_INIT_SCRIPT,
    PLAUSIBLE_INIT_SCRIPT,
    PLAUSIBLE_PAGE_LOAD_SCRIPT,
} from '../csp/inlineScripts';

export type CspEnv = 'dev' | 'staging' | 'production';
export type CspMode = 'report-only' | 'enforce';

/**
 * - 'site': the default policy for ordinary pages.
 * - 'examples': additionally allows 'unsafe-eval', plus the third-party hosts the
 *   archived doc versions load their legacy example runner, sample data and page
 *   chrome from (the ARCHIVE_*_HOSTS lists); applies only to the standalone
 *   example-runner documents and archived doc versions — see EXAMPLES_PATH_CONDITION.
 * - 'campaigns': additionally allows the bryntum.com origin (script/style/font/
 *   connect) for the partnership campaign pages' embedded Gantt demo — without
 *   'unsafe-eval'. See CAMPAIGNS_PATH_CONDITION.
 * - 'ecommerce': additionally allows 'unsafe-inline' and 'unsafe-eval' in script-src
 *   for the separately-managed SPA served under /ecommerce/, whose index.html carries
 *   inline scripts we do not own and part of which evaluates strings as JavaScript
 *   at runtime — see ECOMMERCE_PATH_CONDITION.
 * - 'blog': the self-hosted Ghost blog reverse-proxied under /blog/. Allows
 *   'unsafe-inline' in script-src (the theme ships inline onclick= handlers, which
 *   CSP cannot authorise by hash at all) plus the embed and Mailchimp origins its
 *   posts use — see BLOG_PATH_CONDITION.
 */
export type CspScope = 'site' | 'examples' | 'campaigns' | 'ecommerce' | 'blog';

export interface CspOptions {
    env: CspEnv;
    /** Which policy variant to build. Defaults to 'site'. */
    scope?: CspScope;
    /** Override the trial-licence form origin. Defaults to the per-env value. */
    trialFormOrigin?: string;
}

/** Ordered map of directive name to its allowed sources. */
export type CspDirectives = Record<string, string[]>;

const SELF = "'self'";
const NONE = "'none'";
// In script-src, 'unsafe-inline' is now scope-specific: the 'site' policy
// authorises its few known inline scripts by SHA-256 hash instead (see
// SITE_SCRIPT_HASHES), while 'examples' and 'campaigns' still carry it. In
// style-src it stays everywhere (Theming API runtime <style> injection).
const UNSAFE_INLINE = "'unsafe-inline'";
// Allowed only in the 'examples' scope: the Angular (JIT compiler) and Vue (runtime
// template compiler) examples compile code in the browser. Archived doc versions
// additionally load modules with legacy SystemJS, which evals fetched source.
// Ordinary site pages do not need it — the theme builder's CSS parser used to,
// but now unescapes string literals without eval (see unescapeStringLiteral).
const UNSAFE_EVAL = "'unsafe-eval'";

// SHA-256 hashes authorising the main-page inline <script>s in the 'site' scope
// instead of 'unsafe-inline'. Derived from the SAME constants the pages render
// (src/utils/csp/inlineScripts.ts) so the policy can never drift from what is
// served — edit the script and the hash follows automatically. Added ONLY to the
// 'site' scope: per CSP2+, the presence of a hash makes the browser ignore
// 'unsafe-inline', so the 'examples'/'campaigns' scopes — which still rely on
// 'unsafe-inline' — must NOT carry them. Dev keeps 'unsafe-inline' (no hashes)
// because the Vite/Astro dev server injects its own inline scripts.
//
// NB: this hashes the source string; the browser hashes the rendered bytes. They
// match as long as Astro emits the inline script verbatim (verified in dev; the
// production report-only window is the backstop before enforcing).
const hashInlineScript = (source: string): string =>
    `'sha256-${createHash('sha256').update(source, 'utf8').digest('base64')}'`;

// Astro injects a small, fixed set of inline hydration-runtime scripts that we
// cannot externalise — they are emitted (and minified) by the framework, not
// authored here. Every OTHER site inline script is externalised to a 'self' bundle
// (see ImageCaption, ExpandingSection, FrameworkRedirectPage, etc.), so these are
// the only inline scripts the 'site' scope authorises by hash.
//
// Because the rendered bytes are Astro's build-time output, there is no source
// string to derive these from — they are pinned, and they change when Astro's
// hydration runtime changes, i.e. on an Astro upgrade. ASTRO_HYDRATION_HASHES_VERIFIED_FOR
// records the Astro version they were captured against; cspRules.test.ts fails when
// the installed version no longer matches, so an upgrade cannot silently leave the
// policy stale (which would block hydration site-wide once the CSP is enforced).
//
// === HOW TO REGENERATE AFTER AN ASTRO UPGRADE ===
//   1. yarn nx build ag-grid-docs
//   2. yarn nx run ag-grid-docs:preview:csp           (serves the build with the enforced policy)
//   3. Open https://localhost:4611/ plus a page using each client: directive
//      (load/idle/only/visible) and read the browser console: every blocked inline
//      script logs the missing 'sha256-...' value in its CSP violation. (Equivalently,
//      hash the inline <script> contents in dist and diff against the list below.)
//   4. Replace the hashes below with the new values, and bump
//      ASTRO_HYDRATION_HASHES_VERIFIED_FOR to the new Astro version.
export const ASTRO_HYDRATION_HASHES_VERIFIED_FOR = '7.4.2';
const ASTRO_HYDRATION_SCRIPT_HASHES = [
    "'sha256-1BvDVWLr3QCC20uHhUDi27eDFVJpk1uMQJGIWKUks2I='", // client:load bootstrap
    "'sha256-Y8t0ntteBwH+PqGKUyjWW3CAk+BNJKSoQc0xZ68FjhM='", // client:only bootstrap
    "'sha256-0O7iB6zr9x0r6X6eWYITC9V5q+yWCGAoFvcysBGbY9Q='", // client:visible bootstrap
    "'sha256-xIb/Pa7FUshAu4ihwjchYcQpyCI8eS8kt40GpOAYCz8='", // client:idle bootstrap
    "'sha256-UIrFqcaitjA3OKa9mHKajg3N+0Y7tW9+y0o3QmMFeZQ='", // <astro-island> hydration runtime
];

// Inline scripts injected by third parties — the shared Google Tag Manager container and the
// Enzuzo cookie banner — rather than rendered by this repo, authorised by hash so the site
// scope can stay free of 'unsafe-inline'.
//
// FRAGILE by nature: each pins another party's exact bytes, so editing the tag or snippet
// stops it running, silently. To re-derive a digest take it from the browser's CSP violation
// report, or hash the tag's `vtp_html` string in the gtm.js payload — GTM minifies the body,
// so hashing what is typed into the GTM UI will not reproduce it. The GTM container is shared,
// so a changed digest must be updated in the ag-charts and ag-studio CSPs too.
//
// A GTM tag is hashable only while it interpolates NO GTM variable: macro values are
// substituted into the body before injection, so one `{{…}}` reference makes the bytes vary
// per request and no single hash can cover them. In the container payload a hashable tag's
// `vtp_html` is a plain JSON string, whereas an interpolating one is a
// ["template", …, ["macro",N], …] composition — the tell that its hash cannot be pinned.

// ZoomInfo (WebSights) bootstrap, injected once the visitor accepts functional cookie consent.
// The GTM tag carries a note pointing back here. AG-17134.
const GTM_ZOOMINFO_HASH = "'sha256-41l+jvtOjBgKy9345IStB4j1gGPGFMVXADMHn1Acs6E='";

// Hands the visitor's consent choice from the Enzuzo banner to GTM. Recorded as a source
// string rather than an opaque digest because it is short enough to read, and cspRules.test.ts
// asserts the string still hashes to the browser-reported value so the two cannot drift. It is
// a verbatim copy of Enzuzo's bytes, NOT a source of truth like the DARK_MODE_INIT_SCRIPT
// constants this repo actually renders.
const ENZUZO_GTM_CONSENT_BRIDGE_SCRIPT = 'if (window.enzuzoGtmConsent) { window.enzuzoGtmConsent(); }';

// UTM attribution: a page-view tag stashing first/last-touch UTMs in localStorage, and an
// all-pages tag that installs one `submit` listener and POSTs them to MAKE_WEBHOOK_HOST. Both
// read location.search via URLSearchParams and reach the form through the submit event's
// target, which is what keeps them free of the interpolation that would unpin these digests.
const GTM_UTM_CAPTURE_HASH = "'sha256-UZ79CQlmQa9u4xp1a60kP2//w3o9IvBsC2tdqv57moc='";
const GTM_UTM_WEBHOOK_HASH = "'sha256-7f34QP24yF/YC+G6zSHRCBZrBez6xFf6GbcGIXkZ4K0='";

// An updated version of the GTM UTM-webhook tag above: the submit listener adds a third
// `true` argument to addEventListener, switching it to the capturing phase — otherwise
// byte-identical to GTM_UTM_WEBHOOK_HASH. Kept alongside it until the rollout is complete
// and the old hash is confirmed unused. AG-3390.
const GTM_UTM_WEBHOOK_CAPTURING_PHASE_HASH = "'sha256-7slCn/usH14D/QjSBhHPAkSInIZY56XqT8LTtYE71U8='";

// The two UTM tags above, updated to record referrers. Drop the old hashes once these are live.
const GTM_UTM_CAPTURE_REFERRER_HASH = "'sha256-2Dwh88tmhjfs4eExVkRTFxxyu9sC8w8wrwk8fvfK9q0='";
const GTM_UTM_WEBHOOK_REFERRER_HASH = "'sha256-5PV4HkvyGt/sNNONRAxXGC7mQ6kwlqFcYPvtb1o/1S4='";

// Inline script used by the contact form.
const CONTACT_FORM_SCRIPT_HASH = "'sha256-D3cdipua6lhS2IQ0W0AlSNVVsS+2b/sXycSE8m8PkxY='";

// GTM tag for internal promo tracking: fires a GA4 event. Authored in the shared GTM
// container (not this repo); hash captured from the browser's CSP violation report.
const GTM_PROMO_TRACKING_HASH = "'sha256-nC2/ZWBpMyJEdVw5YxKBKxSMNwMN/lOAPrHk4RcIBbc='";

// GTM tags that start and stop Dash0 website monitoring once Enzuzo consent is granted or
// withdrawn (see DASH0_INGRESS_HOST). Unlike the tags above, their source lives in this repo, in
// the website-monitoring gtmTags module, so they are hashed from that rather than pinned; the GTM
// tags must be copied from it byte for byte.
const WEBSITE_MONITORING_GTM_SCRIPTS = [WEBSITE_MONITORING_GTM_START_SCRIPT, WEBSITE_MONITORING_GTM_STOP_SCRIPT];

const SITE_SCRIPT_HASHES = [
    hashInlineScript(DARK_MODE_INIT_SCRIPT),
    hashInlineScript(PLAUSIBLE_INIT_SCRIPT),
    hashInlineScript(PLAUSIBLE_PAGE_LOAD_SCRIPT),
    hashInlineScript(KBD_PLATFORM_INIT_SCRIPT),
    ...ASTRO_HYDRATION_SCRIPT_HASHES,
    GTM_ZOOMINFO_HASH,
    hashInlineScript(ENZUZO_GTM_CONSENT_BRIDGE_SCRIPT),
    GTM_UTM_CAPTURE_HASH,
    GTM_UTM_WEBHOOK_HASH,
    GTM_UTM_WEBHOOK_CAPTURING_PHASE_HASH,
    GTM_UTM_CAPTURE_REFERRER_HASH,
    GTM_UTM_WEBHOOK_REFERRER_HASH,
    CONTACT_FORM_SCRIPT_HASH,
    GTM_PROMO_TRACKING_HASH,
    ...WEBSITE_MONITORING_GTM_SCRIPTS.map(hashInlineScript),
];

// Enzuzo, the cookie-consent banner that replaces OneTrust. Like OneTrust before it,
// the loader is a tag in the shared Google Tag Manager container rather than markup in
// this repo, so nothing here references these origins directly — the CSP is the only
// place the site declares them.
//
//  - app.enzuzo.com serves the banner bundle (/scripts/cookiebar/<uuid>) and is also the
//    banner's apiHost: once loaded it XHRs its config, the cookie list and consent
//    analytics from /api/public/... on the same origin.
//  - gvl.enzuzo.com serves the IAB TCF Global Vendor List, fetched only when TCF mode is
//    switched on in the Enzuzo console. Allowed up front so enabling TCF later is a
//    console-only change; the TCF library itself comes from cdn.jsdelivr.net, already
//    allowed above.
//
// No script-src hash is needed: GTM injects the banner as an external <script src>, not
// an inline snippet (contrast GTM_ZOOMINFO_HASH). The banner's CSS is injected as inline
// <style>, which style-src 'unsafe-inline' already covers, and its logo image falls under
// the permissive img-src.
//
// NB the banner has three `new Function` paths — templated banner text, "display fields",
// and string-valued integration onConsent handlers — which throw under a policy without
// 'unsafe-eval'. The first two are caught internally and degrade to empty output; the
// third throws uncaught. We are not granting 'unsafe-eval' site-wide for a consent
// banner, so keep the Enzuzo console configuration free of template placeholders and
// string-bodied event handlers.
//
// Independently of those three, the bundle calls eval() unconditionally on load, in a
// guarded fallback that redefines functions it has already defined, so the call achieves
// nothing when it succeeds and costs nothing when it is blocked. It is blocked on every
// page, and that is accepted below so the post-deploy CSP report does not carry it as
// something to fix. The acceptance is deliberately narrow — only eval, only from the
// cookiebar bundle — so a stale hash for the consent bridge, a blocked connect, or an
// eval from any other script still surfaces.

// Packages whose npm build a browser cannot resolve natively come through esm.sh: React and
// React DOM ship CJS only, and rxjs' ESM build imports its own internals without file
// extensions. Both are dependencies of the framework examples, so an Angular example needs this
// host as much as a React one does. Everything else the example runner loads comes from jsdelivr
// or our own origin.
const ESM_SH_HOST = 'https://esm.sh';

const ENZUZO_APP_HOST = 'https://app.enzuzo.com';
const ENZUZO_GVL_HOST = 'https://gvl.enzuzo.com';

// Google Ads (GTM "Google tag" destination AW-873243008, added to the shared GTM container
// alongside the existing GA4 tag). Nothing here references these origins directly — as with
// Enzuzo and LinkedIn, the CSP is the only place the site declares them.
//
// MOST OF THIS ONLY FIRES ONCE MARKETING CONSENT IS GRANTED. Under the default
// consent-denied state gtag.js sends a single non-personalised beacon (npa=1) and nothing
// else, so testing without accepting cookies in the Enzuzo banner shows almost none of these
// violations. Accept all cookies first, or the policy will look complete when it is not.
//
//  - googleads.g.doubleclick.net serves the view-through conversion / remarketing tag
//    (/pagead/viewthroughconversion/<id>), injected as an external <script>, so it is
//    script-src. Its own hn= parameter names googleadservices.com, which is a hint carried in
//    the URL rather than a second request.
//  - ad.doubleclick.net takes the /ccm/s/collect conversion hit, sent with the Fetch API and
//    so governed by connect-src. Distinct from stats.g.doubleclick.net, already allowed above.
//  - googleadservices.com and pagead2.googlesyndication.com take the /pagead/conversion and
//    /ccm/conversion beacons, tried with fetch() before an <img> fallback; without them the
//    beacon silently degrades to the less reliable pixel. www.google.com (already allowed for
//    reCAPTCHA) is the third host the same beacon tries.
//
// Deliberately NOT allowed until a violation actually shows up, matching the LinkedIn note
// below: adservice.google.com/pagead/regclk and ade.googlesyndication.com/ddm/activity, which
// appear as dead fallbacks in every gtag.js payload, and the ad.doubleclick.net image pixels
// the permissive img-src already covers.
const GOOGLE_ADS_SDK_HOST = 'https://googleads.g.doubleclick.net';
const GOOGLE_ADS_CONVERSION_HOSTS = [
    'https://www.googleadservices.com',
    'https://pagead2.googlesyndication.com',
    'https://ad.doubleclick.net',
];

/**
 * Violations the site policy knowingly produces and will not be changed to fix. Read by the
 * page-verification suite's CSP reporter (scripts/csp/cspViolationReporter.ts) so the
 * post-deploy report marks them accepted rather than raising them. Each entry's reasoning
 * belongs in the comment above the host it concerns, not here.
 */
export const ACCEPTED_CSP_VIOLATIONS: AcceptedCspViolation[] = [
    {
        directive: 'script-src',
        blockedUri: 'eval',
        // The bundle path carries the account id; match the path, not the whole URL.
        sourceFilePrefix: `${ENZUZO_APP_HOST}/scripts/cookiebar/`,
        reason: "Enzuzo's banner bundle calls eval() in a redundant fallback on load; 'unsafe-eval' is not granted site-wide for a consent banner (see ENZUZO_APP_HOST in cspRules.ts).",
    },
];

// The LinkedIn Insight Tag (LinkedIn Ads conversion tracking and website demographics).
// Like ZoomInfo and Enzuzo, it is a tag in the shared Google Tag Manager container rather
// than markup in this repo, so nothing here references these origins directly — the CSP is
// the only place the site declares them.
//
//  - snap.licdn.com serves the tag. /li.lms-analytics/insight.min.js is only a router: it
//    injects insight.beta.min.js or insight.old.min.js from the same origin depending on the
//    data-partner id. Both are external <script src>, so no script-src hash is needed
//    (contrast GTM_ZOOMINFO_HASH).
//  - px.ads.linkedin.com is the only origin either payload contacts. Its /collect and
//    /insight_tag_errors.gif endpoints are image pixels, which the permissive img-src already
//    covers, but the website-actions gateway (SEND_EVENT '/wa/', sent via sendBeacon) and
//    /attribution_trigger (fetch) are governed by connect-src.
//
// Deliberately NOT allowed, despite all appearing on LinkedIn's published required-domains
// list: px4.ads.linkedin.com, dc.ads.linkedin.com, p.adsymptotic.com, the linkedin.oribi.io
// hosts and the legacy sjs.bizographics.com loader. Parsing every string literal in both
// payloads turns up none of them — the only 'oribi' strings are a DOM event name and a
// storage key, not hosts. Pixel hosts reached by server-side redirect stay covered by
// img-src; add a script-src/connect-src entry only if a violation actually shows up.
const LINKEDIN_SDK_HOST = 'https://snap.licdn.com';
const LINKEDIN_BEACON_HOST = 'https://px.ads.linkedin.com';

// The Make (formerly Integromat) webhook that receives UTM attribution, POSTed with fetch()
// on form submit by the GTM tag behind GTM_UTM_WEBHOOK_HASH. Nothing here references the
// origin directly, so — as with Enzuzo and LinkedIn — the CSP is the only place the site
// declares it. connect-src only: the tag itself is covered by that hash, not by an origin.
//
// Regional host — Make gives each account a zone-specific webhook domain (eu2 here), so
// this changes if the automation is recreated in another zone.
const MAKE_WEBHOOK_HOST = 'https://hook.eu2.make.com';

// Dash0 website monitoring (real user monitoring), run by
// @ag-website-shared/components/website-monitoring once GTM reports analytics consent (see
// WEBSITE_MONITORING_GTM_SCRIPTS). The SDK is bundled from npm and served from our own origin, so
// it needs no script-src origin; this is where it sends its OTLP traces and logs, with fetch() and
// sendBeacon.
//
// Regional host — this changes if the Dash0 organisation moves region, along with
// PUBLIC_DASH0_ENDPOINT_URL in the .env.build.* files.
const DASH0_INGRESS_HOST = 'https://ingress.eu-west-1.aws.dash0.com';

// The AG Grid × Bryntum partnership campaign pages embed a live Bryntum Gantt
// demo that loads its bundle, stylesheet, Font Awesome webfonts and dataset from
// bryntum.com. Allowed only in the 'campaigns' scope so the rest of the site does
// not trust this third-party origin. The pages are deliberately NOT granted
// 'unsafe-eval': if the Bryntum bundle's runtime new Function() path turns out to
// be exercised, re-allowing it is a separate, conscious decision.
const BRYNTUM_HOST = 'https://bryntum.com';

// The Mailchimp newsletter-signup embed, used by both the Ghost blog and the archived doc
// versions' page chrome: the validation bundle (which also carries the jQuery the embed's
// inline snippet expects — 'jQuery is not defined' without it), the JSONP subscribe endpoint
// the bundle loads as a <script src>, and the embed stylesheet.
const MAILCHIMP_VALIDATE_SCRIPT = 'https://s3.amazonaws.com/downloads.mailchimp.com/js/mc-validate.js';
const MAILCHIMP_JSONP_HOST = 'https://ag-grid.us11.list-manage.com';
const MAILCHIMP_STYLE_HOST = 'https://cdn-images.mailchimp.com';
// Embedded tweets: widgets.js (script-src) renders each tweet into an iframe on the same origin.
const TWITTER_PLATFORM_HOST = 'https://platform.twitter.com';
// GitHub star/fork buttons: buttons.js (script-src) renders into an iframe on the same origin.
const GITHUB_BUTTONS_HOST = 'https://buttons.github.io';

// Hosts the archived doc versions (/archive/<version>/, matched by EXAMPLES_PATH_CONDITION)
// depend on but the current site does not. The snapshots are immutable, so the CSP is the
// only place these can be allowed (AG-18490).
//
// Example runner:
//  - unpkg.com: v25 to v28.1 framework examples load SystemJS, zone.js and core-js from it
//    as <script src>, and their systemjs.config.js maps every package to it, which SystemJS
//    then fetches over XHR. So script-src and connect-src.
//  - raw.githubusercontent.com: pre-v25 examples fetch their sample data from it.
//
// Page chrome (the docs pages themselves, not the examples):
//  - ajax.googleapis.com: the Web Font Loader (v16 to v24) and AngularJS (v14/v15).
//  - Mailchimp newsletter signup: every version up to v28 carries the embed stylesheet;
//    v16 to v24 also load mc-validate.js and its list-manage JSONP subscribe call.
//  - Embedded tweets and GitHub buttons (v14 to v24); v14/v15 embed the GitHub button
//    iframe from ghbtns.com directly instead of via buttons.js.
//  - maxcdn.bootstrapcdn.com: Font Awesome 4 stylesheet and webfonts (v14 to v24).
const ARCHIVE_SCRIPT_HOSTS = [
    'https://unpkg.com',
    'https://ajax.googleapis.com',
    MAILCHIMP_VALIDATE_SCRIPT,
    MAILCHIMP_JSONP_HOST,
    TWITTER_PLATFORM_HOST,
    GITHUB_BUTTONS_HOST,
];
const ARCHIVE_CONNECT_HOSTS = ['https://unpkg.com', 'https://raw.githubusercontent.com'];
const ARCHIVE_STYLE_HOSTS = [MAILCHIMP_STYLE_HOST, 'https://maxcdn.bootstrapcdn.com'];
const ARCHIVE_FONT_HOSTS = ['https://maxcdn.bootstrapcdn.com'];
const ARCHIVE_FRAME_HOSTS = [TWITTER_PLATFORM_HOST, GITHUB_BUTTONS_HOST, 'https://ghbtns.com'];

// Apache <If> expression matching the URL paths that get the 'examples' scope:
// the standalone example-runner documents and archived doc versions (uploaded
// separately but served from this vhost, so they inherit the root .htaccess).
export const EXAMPLES_PATH_CONDITION = '%{REQUEST_URI} =~ m#^/(examples|archive)/#';

// Apache <If> expression matching the partnership campaign pages that get the
// 'campaigns' scope — both the live page (/campaigns/bryntum-gantt/) and its
// archived copies (/archive/<version>/campaigns/bryntum-gantt/), which are served
// from the same vhost and would otherwise fall under the 'examples' scope (matched
// by EXAMPLES_PATH_CONDITION) and lose the bryntum.com allowances. The optional
// /archive/<version> prefix covers the archived snapshots.
export const CAMPAIGNS_PATH_CONDITION = '%{REQUEST_URI} =~ m#^(?:/archive/[^/]+)?/campaigns/#';

// Apache <If> expression matching the ecommerce SPA (deployed under /ecommerce/ on
// the production www vhost, but built and owned by a separate team). Its index.html
// carries inline <script>s — a Google Tag Manager loader and a base-href bootstrap —
// that the tightened 'site' policy blocks. We do not control that file, so authorising
// the scripts by hash would silently break the checkout the moment the other team
// re-generates index.html. Instead this scope re-allows 'unsafe-inline' in script-src
// for these paths, plus 'unsafe-eval' because part of the app evaluates strings as
// JavaScript at runtime (EvalError without it). The SPA uses hash-based routing, so its
// in-app routes live in the URL fragment, which is never sent to the server — the
// eval-using routes cannot be path-scoped separately, so the whole /ecommerce/ scope
// carries 'unsafe-eval'. The strict connect-src/frame-src/form-action
// that already govern the payment POST, Firebase Auth and Realex HPP iframe stay in
// force. No JS PATH_REGEXP counterpart because the dev/preview middleware never serves
// /ecommerce/. AG-17134.
export const ECOMMERCE_PATH_CONDITION = '%{REQUEST_URI} =~ m#^/ecommerce/#';

// The self-hosted Ghost blog, reverse-proxied to 127.0.0.1:2368 under /blog/.
//
// UNLIKE every other *_PATH_CONDITION here, this one is NOT used inside an <If>.
// <If> sections are merged during request mapping, which a proxied request skips,
// so an <If> block never fires on a proxied response. It must be emitted as a
// mod_headers `expr=` condition instead, which is evaluated in that module's own
// output filter. For the same reason the block belongs in the VHOST, not the
// generated docroot .htaccess — a proxied request never reads that either.
//
// No JS PATH_REGEXP counterpart: the dev/preview middleware never serves /blog/.
export const BLOG_PATH_CONDITION = '%{REQUEST_URI} =~ m#^/blog/#';

// Apache <If> expression matching the staging-only /branch-builds/ tree: a directory
// of full per-branch documentation builds, preserved across deployments (backed up
// and restored by scripts/deployments/*) rather than produced by this build. Each is
// an arbitrary historical snapshot of the docs at whatever code — and CSP needs —
// existed when that branch was built: old example HTML carries inline event handlers
// (onclick=, onchange=, …) and eval that the tightened site policy blocks, and CSP
// cannot authorise inline event handlers by hash at all. The tree is internal and
// password-protected, so it is exempted from the CSP entirely (see
// getBranchBuildsCspIfOverride) rather than force-fitted to a scope. Staging-only:
// the tree does not exist on production www. No JS PATH_REGEXP counterpart because
// the dev/preview middleware never serves these paths.
export const BRANCH_BUILDS_PATH_CONDITION = '%{REQUEST_URI} =~ m#^/branch-builds/#';

// JS equivalents of the *_PATH_CONDITION Apache rules above, for the dev-server
// (agDevCsp) and preview-server (preview-csp) middleware that scope the served
// CSP by URL path. Keep these in sync with the Apache conditions.
export const EXAMPLES_PATH_REGEXP = /^\/(examples|archive)\//;
// Matches /campaigns/ and archived /archive/<version>/campaigns/ — see
// CAMPAIGNS_PATH_CONDITION. An archived campaign path matches BOTH this and
// EXAMPLES_PATH_REGEXP, so the middleware resolvers must test campaigns first
// (mirroring the Apache <If> precedence where the campaigns block trails examples).
export const CAMPAIGNS_PATH_REGEXP = /^(?:\/archive\/[^/]+)?\/campaigns\//;

// 'self' resolves to grid-staging.ag-grid.com on staging / localhost in dev, so
// cross-subdomain references to the production host need an explicit allowance.
// Harmless on production where 'self' already covers www.ag-grid.com.
const AG_GRID_HOSTS = 'https://*.ag-grid.com';

// Origins the Ghost blog's post content needs beyond the site policy
const BLOG_SCRIPT_HOSTS = [
    TWITTER_PLATFORM_HOST, // embedded tweets (widgets.js)
    'https://widget.spreaker.com', // podcast embeds
    MAILCHIMP_VALIDATE_SCRIPT,
    // The newsletter signup form submits via mc-validate's jQuery JSONP: the subscribe
    // call is loaded as a <script src> pointing at /subscribe/post-json on this origin,
    // so it needs script-src on top of the form-action entry in the base policy.
    MAILCHIMP_JSONP_HOST,
];

// Ghost Admin (/blog/ghost/) loads its editor and settings fonts from Bunny Fonts. The
// settings screen is a lazy-loaded chunk whose preload fails when that stylesheet is
// blocked, so without these the whole settings page fails to open.
const BUNNY_FONTS_HOST = 'https://fonts.bunny.net';

const BLOG_STYLE_HOSTS = [
    MAILCHIMP_STYLE_HOST, // Mailchimp embed stylesheet
    BUNNY_FONTS_HOST,
];

const BLOG_FONT_HOSTS = [BUNNY_FONTS_HOST];

const BLOG_FRAME_HOSTS = [
    // The apex, listed explicitly: CSP host wildcards do not match a bare domain, so
    // AG_GRID_HOSTS does not cover it, and 'self' is www. 35 post embeds target it.
    'https://ag-grid.com',
    'https://stackblitz.com',
    'https://codesandbox.io',
    'https://embed.plnkr.co',
    'https://*.github.io',
    TWITTER_PLATFORM_HOST,
    'https://open.spotify.com',
    'https://player.simplecast.com',
    'https://widget.spreaker.com',
    'https://whimsical.com', // draft posts only today
    'https://snappify.com', // draft posts only today
];

// The trial-licence form posts to a different Cloud Function per environment
// (see PUBLIC_TRIAL_LICENCE_FORM_URL in the .env.build.* files).
const TRIAL_FORM_ORIGIN: Record<CspEnv, string> = {
    dev: 'https://us-central1-stripe-testing-19784.cloudfunctions.net',
    staging: 'https://us-central1-stripe-testing-19784.cloudfunctions.net',
    production: 'https://us-central1-aggrid-ecommerce.cloudfunctions.net',
};

// The contact form posts to Salesforce Web-to-Lead — a sandbox org in non-prod,
// the live org in production (see CONTACT_FORM_DATA in
// external/ag-website-shared/src/constants.ts).
const SALESFORCE_FORM_ORIGIN: Record<CspEnv, string> = {
    dev: 'https://test.salesforce.com',
    staging: 'https://test.salesforce.com',
    production: 'https://webto.salesforce.com',
};

// The ecommerce checkout renders the Realex/Global Payments Hosted Payment Page
// (rxp-hpp.js) in an iframe and POSTs the payment form to it — sandbox host in
// non-prod, live host in production (see globalPaymentsServiceUrl in the
// ag-grid-ecommerce frontend environments). Governs frame-src and form-action.
const REALEX_HPP_ORIGIN: Record<CspEnv, string> = {
    dev: 'https://pay.sandbox.realexpayments.com',
    staging: 'https://pay.sandbox.realexpayments.com',
    production: 'https://pay.realexpayments.com',
};

// Firebase Auth (ecommerce checkout) renders an auth-handshake iframe served from
// the project's authDomain (<projectId>.firebaseapp.com) — the non-prod project is
// stripe-testing-19784 (same project backing the non-prod trial-form Cloud
// Functions), the live project is aggrid-ecommerce. Governs frame-src.
const FIREBASE_AUTH_ORIGIN: Record<CspEnv, string> = {
    dev: 'https://stripe-testing-19784.firebaseapp.com',
    staging: 'https://stripe-testing-19784.firebaseapp.com',
    production: 'https://aggrid-ecommerce.firebaseapp.com',
};

// Dev-server-only extras (HMR + cross-port preview). Never emitted for staging
// or production.
const DEV_SCRIPT_SRC = ['https://localhost:4610', 'https://localhost:4611'];
const DEV_CONNECT_SRC = ['https://localhost:4610', 'https://localhost:4611', 'ws://localhost:*', 'wss://localhost:*'];

export function getCspDirectives(options: CspOptions): CspDirectives {
    const { env } = options;
    const scope = options.scope ?? 'site';
    const trialFormOrigin = options.trialFormOrigin ?? TRIAL_FORM_ORIGIN[env];
    const salesforceFormOrigin = SALESFORCE_FORM_ORIGIN[env];
    const realexHppOrigin = REALEX_HPP_ORIGIN[env];
    const firebaseAuthOrigin = FIREBASE_AUTH_ORIGIN[env];

    const directives: CspDirectives = {
        'default-src': [SELF],
        'script-src': [
            SELF,
            AG_GRID_HOSTS,
            'https://plausible.io',
            'https://www.googletagmanager.com',
            'https://www.google-analytics.com', // Universal Analytics analytics.js (GTM-injected after cookie consent)
            'https://cdn.jsdelivr.net',
            ESM_SH_HOST, // example-runner: React's and rxjs' ES module builds
            'https://cdnjs.cloudflare.com',
            'https://js.zi-scripts.com', // ZoomInfo tag (injected via GTM)
            'https://*.zoominfo.com', // ZoomInfo FormComplete
            LINKEDIN_SDK_HOST, // LinkedIn Insight Tag SDK (injected via GTM)
            GOOGLE_ADS_SDK_HOST, // Google Ads view-through conversion / remarketing tag
            'https://www.google.com', // reCAPTCHA
            'https://www.gstatic.com', // reCAPTCHA
            'https://apis.google.com', // Firebase Auth (ecommerce checkout): GAPI client loads the auth iframe
            'https://www.youtube.com', // YouTube iframe JS API (loads into the page)
            ENZUZO_APP_HOST, // Enzuzo cookie-consent banner (GTM-injected)
            'blob:', // ZoomInfo zi-tag.js bootstraps a blob: URL script
            // 'unsafe-inline' (examples/campaigns/dev) or SHA-256 hashes (site) added per scope below.
        ],
        // 'unsafe-inline' stays: the Theming API injects <style> elements at
        // runtime (live grids run directly on the homepage/demo pages), inline
        // style attributes are pervasive, and static Apache hosting rules out
        // per-request nonces.
        'style-src': [
            SELF,
            'https://fonts.googleapis.com',
            'https://use.fontawesome.com',
            'https://cdn.jsdelivr.net',
            'https://cdnjs.cloudflare.com',
            UNSAFE_INLINE,
        ],
        'font-src': [
            SELF,
            'https://fonts.gstatic.com',
            'https://use.fontawesome.com',
            'https://cdn.jsdelivr.net',
            'https://cdnjs.cloudflare.com',
            'data:',
        ],
        // Relaxed to https:. Images/media are open-ended (badges, flag CDNs,
        // podcast audio, blog/showcase images) and a weak XSS vector — the strict
        // script-src/connect-src/frame-src below carry the protection.
        'img-src': [SELF, 'data:', 'blob:', 'https:'],
        'connect-src': [
            SELF,
            AG_GRID_HOSTS,
            'https://plausible.io',
            'https://*.algolia.net',
            'https://*.algolianet.com',
            'https://*.google-analytics.com', // GA4 incl. regional collect endpoints (region1/2.google-analytics.com)
            'https://*.analytics.google.com',
            'https://analytics.google.com', // GA4 apex collect endpoint (not matched by the *. wildcard)
            'https://stats.g.doubleclick.net',
            'https://flagcdn.com',
            'https://www.googletagmanager.com',
            'https://cdn.jsdelivr.net', // example-runner: framework and library ES modules
            ESM_SH_HOST, // example-runner: React's and rxjs' ES module builds
            'https://cdnjs.cloudflare.com', // example-runner legacy deps (XHR)
            'https://js.zi-scripts.com', // ZoomInfo
            'https://*.zoominfo.com', // ZoomInfo
            LINKEDIN_BEACON_HOST, // LinkedIn Insight Tag: website-actions beacon and attribution-trigger fetch
            'https://www.google.com', // reCAPTCHA (api2/clr XHR)
            ...GOOGLE_ADS_CONVERSION_HOSTS, // Google Ads (AW-873243008) conversion/remarketing beacon
            ENZUZO_APP_HOST, // Enzuzo banner config, cookie list and consent-analytics XHR
            ENZUZO_GVL_HOST, // Enzuzo-hosted IAB TCF Global Vendor List
            MAKE_WEBHOOK_HOST, // UTM-attribution POST on form submit (injected via GTM)
            DASH0_INGRESS_HOST, // Dash0 website monitoring telemetry
            'https://www.googleapis.com', // Firebase Auth (ecommerce checkout): identitytoolkit REST
            'https://securetoken.googleapis.com', // Firebase Auth ID-token refresh
            trialFormOrigin,
        ],
        'frame-src': [
            SELF,
            'https://www.googletagmanager.com',
            'https://www.youtube.com',
            'https://www.google.com', // reCAPTCHA challenge iframe
            realexHppOrigin, // ecommerce checkout: Realex Hosted Payment Page iframe
            firebaseAuthOrigin, // ecommerce checkout: Firebase Auth handshake iframe
        ],
        'media-src': [SELF, 'data:', 'blob:', 'https:'],
        'worker-src': [SELF, 'blob:'],
        'object-src': [NONE],
        'base-uri': [SELF],
        'form-action': [
            SELF,
            trialFormOrigin,
            salesforceFormOrigin,
            realexHppOrigin, // ecommerce checkout: payment form POST to Realex HPP
            'https://codesandbox.io', // example-runner "Open in CodeSandbox" form POST
            'https://plnkr.co', // example-runner "Open in Plunker" form POST
            'https://ag-grid.us11.list-manage.com', // Beyond the Prompt "notify me" Mailchimp signup POST
        ],
        'frame-ancestors': [SELF, AG_GRID_HOSTS], // allow *.ag-grid.com (e.g. blog) to embed examples
    };

    // script-src inline handling, by scope (and environment for 'site').
    if (scope === 'examples') {
        directives['script-src'].push(UNSAFE_EVAL, UNSAFE_INLINE, ...ARCHIVE_SCRIPT_HOSTS);
        directives['style-src'].push(...ARCHIVE_STYLE_HOSTS);
        directives['font-src'].push(...ARCHIVE_FONT_HOSTS);
        directives['connect-src'].push(...ARCHIVE_CONNECT_HOSTS);
        directives['frame-src'].push(...ARCHIVE_FRAME_HOSTS);
    } else if (scope === 'campaigns') {
        directives['script-src'].push(BRYNTUM_HOST, UNSAFE_INLINE);
        directives['style-src'].push(BRYNTUM_HOST);
        directives['font-src'].push(BRYNTUM_HOST);
        directives['connect-src'].push(BRYNTUM_HOST);
    } else if (scope === 'ecommerce') {
        // Separately-managed SPA under /ecommerce/: allow its inline scripts via
        // 'unsafe-inline' (no site hashes — a hash would make the browser ignore
        // 'unsafe-inline'), plus 'unsafe-eval' because part of the app evaluates
        // strings as JavaScript at runtime. Hash-based routing means the eval-using
        // routes never reach the server, so 'unsafe-eval' cannot be path-scoped narrower
        // than the whole /ecommerce/ scope. See ECOMMERCE_PATH_CONDITION.
        directives['script-src'].push(UNSAFE_INLINE, UNSAFE_EVAL);
    } else if (scope === 'blog') {
        // Ghost theme output carries three inline onclick= handlers (the mobile-menu
        // toggle in site-header.hbs and the two share-window handlers in post.hbs),
        // which CSP cannot authorise by hash at all, plus six Handlebars-rendered
        // inline <script>s — and post bodies can add more through the editor. So
        // 'unsafe-inline' rather than hashes, and NO SITE_SCRIPT_HASHES: a hash makes
        // the browser ignore 'unsafe-inline'. This branch sits inside the chain so it
        // inherits the else that skips them. No 'unsafe-eval' — nothing on the blog
        // evaluates strings as JavaScript.
        directives['script-src'].push(UNSAFE_INLINE, ...BLOG_SCRIPT_HOSTS);
        directives['style-src'].push(...BLOG_STYLE_HOSTS);
        directives['font-src'].push(...BLOG_FONT_HOSTS);
        directives['frame-src'].push(AG_GRID_HOSTS, ...BLOG_FRAME_HOSTS);
    } else if (env === 'dev') {
        // Dev server (Vite/Astro) injects its own inline scripts for HMR/hydration
        // that the static build does not; keep 'unsafe-inline' locally rather than
        // block them. The hash-based site policy is validated on staging/production.
        directives['script-src'].push(UNSAFE_INLINE);
    } else {
        // 'site' on staging/production: authorise the known inline scripts by hash.
        directives['script-src'].push(...SITE_SCRIPT_HASHES);
    }

    if (env === 'dev') {
        directives['script-src'].push(...DEV_SCRIPT_SRC);
        directives['connect-src'].push(...DEV_CONNECT_SRC);
    }

    return directives;
}

/** Build the single-line CSP value (suitable for an HTTP header). */
export function getCspValue(options: CspOptions): string {
    const directives = getCspDirectives(options);
    const names = Object.keys(directives);
    const parts: string[] = [];
    for (let i = 0, len = names.length; i < len; ++i) {
        const name = names[i];
        parts.push(`${name} ${directives[name].join(' ')}`);
    }
    return parts.join('; ');
}

export function getCspHeaderName(mode: CspMode): string {
    return mode === 'enforce' ? 'Content-Security-Policy' : 'Content-Security-Policy-Report-Only';
}

/** Build the full Apache `.htaccess`/vhost `Header` directive line. */
export function getCspHtaccessLine(options: CspOptions, mode: CspMode): string {
    return `Header always set ${getCspHeaderName(mode)} "${getCspValue(options)}"`;
}

/**
 * Build the full `.htaccess` CSP block.
 *
 * Unsets both inherited header forms first so the page is governed only by this
 * policy — clears the legacy wildcard CSP set on the staging vhost (otherwise it
 * would be served alongside this one). Use for staging, where this .htaccess fully
 * owns the policy; production keeps the vhost wildcard during its report-only window
 * (dual-policy), so it uses getCspHtaccessLine instead.
 */
export function getCspHtaccessBlock(options: CspOptions, mode: CspMode): string {
    const lines: string[] = ['# Override the CSP set on the staging vhost (the legacy wildcard).'];
    // Always replace the inherited report-only header so it does not double-report. Only
    // unset the inherited *enforced* wildcard when this block enforces — during the
    // report-only window keep it for baseline protection rather than leaving the page
    // with no enforced CSP.
    if (mode === 'enforce') {
        lines.push('Header always unset Content-Security-Policy');
    }
    lines.push('Header always unset Content-Security-Policy-Report-Only');
    lines.push(getCspHtaccessLine(options, mode));
    return lines.join('\n');
}

/**
 * Build an Apache `<If>` block that replaces the CSP header for the requests
 * matching `condition` with the given scope's policy.
 *
 * A second CSP policy can only tighten (browsers enforce the intersection), so a
 * relaxation must unset and re-set the header rather than add another one. <If>
 * sections merge after all other configuration, so this unset+set deterministically
 * replaces whatever header was set site-wide for matching requests.
 */
function getCspIfOverride(condition: string, comment: string[], options: CspOptions, mode: CspMode): string {
    const headerName = getCspHeaderName(mode);
    return [
        ...comment,
        `<If "${condition}">`,
        `    Header always unset ${headerName}`,
        `    ${getCspHtaccessLine(options, mode)}`,
        '</If>',
    ].join('\n');
}

/**
 * The `<If>` override re-allowing 'unsafe-eval' for the example-runner documents
 * and archived doc versions matched by EXAMPLES_PATH_CONDITION.
 */
export function getExamplesCspIfOverride(options: Omit<CspOptions, 'scope'>, mode: CspMode): string {
    return getCspIfOverride(
        EXAMPLES_PATH_CONDITION,
        [
            "# Example-runner documents and archived doc versions additionally need 'unsafe-eval'",
            '# (the Angular JIT and Vue runtime template compilers compile in the browser;',
            '# archived versions additionally eval-load modules with SystemJS), and the archived',
            '# versions need the third-party hosts their legacy example runner and page chrome load from.',
        ],
        { ...options, scope: 'examples' },
        mode
    );
}

/**
 * The `<If>` override allowing the bryntum.com origin for the partnership campaign
 * pages matched by CAMPAIGNS_PATH_CONDITION (no extra 'unsafe-eval').
 */
export function getCampaignsCspIfOverride(options: Omit<CspOptions, 'scope'>, mode: CspMode): string {
    return getCspIfOverride(
        CAMPAIGNS_PATH_CONDITION,
        [
            '# Partnership campaign pages embed a live Bryntum Gantt demo that loads its bundle,',
            '# stylesheet, Font Awesome webfonts and dataset from bryntum.com.',
        ],
        { ...options, scope: 'campaigns' },
        mode
    );
}

/**
 * The `<If>` override re-allowing 'unsafe-inline' and 'unsafe-eval' in script-src for
 * the separately-managed ecommerce SPA matched by ECOMMERCE_PATH_CONDITION.
 */
export function getEcommerceCspIfOverride(options: Omit<CspOptions, 'scope'>, mode: CspMode): string {
    return getCspIfOverride(
        ECOMMERCE_PATH_CONDITION,
        [
            '# The ecommerce SPA (served under /ecommerce/, built by a separate team) has inline',
            '# <script>s in its index.html (a GTM loader and a base-href bootstrap) that the site',
            "# policy blocks. We do not own that file, so re-allow 'unsafe-inline' in script-src for",
            "# these paths, plus 'unsafe-eval' because part of the app eval-compiles at runtime",
            '# (hash routing keeps it under this same /ecommerce/ scope).',
        ],
        { ...options, scope: 'ecommerce' },
        mode
    );
}

/**
 * The `<If>` override that drops the CSP header entirely for the staging-only
 * /branch-builds/ tree matched by BRANCH_BUILDS_PATH_CONDITION.
 *
 * Unlike the examples/campaigns overrides — which unset the inherited header and
 * re-set a relaxed-but-still-restrictive policy — this one only unsets it, leaving
 * no Content-Security-Policy for these paths. Branch builds are arbitrary, internal,
 * password-protected snapshots of past documentation builds whose pages predate (and
 * cannot satisfy) the tightened site policy; notably their example HTML uses inline
 * event handlers, which CSP cannot authorise by hash. `mode` selects which header
 * form to clear so this drops whichever header the site-wide block set for the page.
 */
export function getBranchBuildsCspIfOverride(mode: CspMode): string {
    const headerName = getCspHeaderName(mode);
    return [
        '# /branch-builds/ holds preserved per-branch documentation builds (staging only):',
        '# arbitrary historical snapshots, internal and password-protected, whose pages predate',
        "# the tightened policy (e.g. inline event handlers, which CSP can't authorise by hash).",
        '# Drop the CSP entirely for them rather than force-fit a scope.',
        `<If "${BRANCH_BUILDS_PATH_CONDITION}">`,
        `    Header always unset ${headerName}`,
        '</If>',
    ].join('\n');
}

/**
 * The vhost override applying the 'blog' policy to the reverse-proxied Ghost blog
 * matched by BLOG_PATH_CONDITION.
 *
 * Deliberately NOT an `<If>` block, and deliberately not part of
 * getScopedCspHtaccessBlock. Two things make the blog unlike every other scope here:
 *
 *  - A proxied request never reads the docroot `.htaccess`. `ProxyPass /blog/` maps the
 *    request to the proxy handler instead of the filesystem, so anything emitted into the
 *    generated `.htaccess` simply does not apply to /blog/*. These lines belong in the
 *    vhost.
 *  - `<If>` does not fire on a proxied response. `<If>` sections are merged during request
 *    mapping, which proxying skips, so the header would never appear. The mod_headers
 *    `expr=` third argument is evaluated in that module's own output filter instead, which
 *    does run for proxied responses.
 *
 * `always` is required so non-2xx Ghost responses (404s in particular) are covered too.
 *
 * The `unset` is not tidiness. Requests reaching the Mirror box traverse two Apache
 * instances, and `always` writes to err_headers_out while the upstream instance's copy sits
 * in headers_out — Apache emits both tables, so `set` alone appends a second header rather
 * than replacing the first. Browsers enforce the intersection of multiple CSP headers, so
 * two copies that ever diverge would silently narrow the policy to their overlap.
 */
export function getBlogCspExprOverride(options: Omit<CspOptions, 'scope'>, mode: CspMode): string {
    const headerName = getCspHeaderName(mode);
    const condition = `"expr=${BLOG_PATH_CONDITION}"`;
    // No comment lines in the emitted output — the rationale above is for whoever reads this
    // function, not for the Apache config, and getBlogVhostHeaderFragment already heads the
    // block it goes into.
    return [
        `Header always unset ${headerName} ${condition}`,
        `${getCspHtaccessLine({ ...options, scope: 'blog' }, mode)} ${condition}`,
    ].join('\n');
}

/**
 * Build the full `.htaccess` CSP block with the path-scoped policy split: the
 * 'site' policy (no 'unsafe-eval', no third-party embeds) for ordinary pages,
 * replaced by the 'examples' policy for EXAMPLES_PATH_CONDITION paths, the
 * 'campaigns' policy for CAMPAIGNS_PATH_CONDITION paths, and the 'ecommerce' policy
 * for ECOMMERCE_PATH_CONDITION paths.
 *
 * The overrides target non-overlapping path prefixes (/examples|/archive, /campaigns,
 * /ecommerce), so their relative order does not matter.
 */
export function getScopedCspHtaccessBlock(options: Omit<CspOptions, 'scope'>, mode: CspMode): string {
    return [
        getCspHtaccessBlock({ ...options, scope: 'site' }, mode),
        '',
        getExamplesCspIfOverride(options, mode),
        '',
        getCampaignsCspIfOverride(options, mode),
        '',
        getEcommerceCspIfOverride(options, mode),
    ].join('\n');
}
