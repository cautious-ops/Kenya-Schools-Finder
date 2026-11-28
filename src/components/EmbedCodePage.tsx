import React, { useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { Check, Code2, Copy, ExternalLink, Globe, Plus, Trash2 } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { DirectoryMeta, EmbedWidgetItem } from '../types';
import { trackEmbedEvent } from '../utils/analyticsClient';
import { generateSafeId } from '../utils/crypto';
import { toTitleCase } from '../utils/schoolLanguage';

interface EmbedCodePageProps {
  meta: DirectoryMeta | null;
  user: User | null;
  onNavigate: (path: string) => void;
}

export const EmbedCodePage: React.FC<EmbedCodePageProps> = ({ meta, user, onNavigate }) => {
  const [theme, setTheme] = useState<'light' | 'dark' | 'auto'>('light');
  const [county, setCounty] = useState('');
  const [height, setHeight] = useState(560);
  const [limit, setLimit] = useState(8);
  const [siteName, setSiteName] = useState('');
  const [siteDomain, setSiteDomain] = useState('');
  const [platform, setPlatform] = useState<'wordpress' | 'html' | 'other'>('wordpress');

  const [snippetTab, setSnippetTab] = useState<'iframe' | 'script' | 'wp-shortcode'>('iframe');
  const [copiedTab, setCopiedTab] = useState<string | null>(null);

  const [savedWidgets, setSavedWidgets] = useState<EmbedWidgetItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    if (!user || !user.emailVerified) {
      setSavedWidgets([]);
      return;
    }
    const q = query(
      collection(db, 'embedWidgets'),
      where('ownerUid', '==', user.uid),
      orderBy('createdAt', 'desc'),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: EmbedWidgetItem[] = [];
        snap.forEach((d) => list.push(d.data() as EmbedWidgetItem));
        setSavedWidgets(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'embedWidgets');
      },
    );
    return () => unsub();
  }, [user]);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://kenyaschools.vercel.app';

  const cleanTag = siteDomain
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .split('/')[0]
    .replace(/[^a-z0-9.:_-]/g, '')
    .slice(0, 100);

  const embedUrlParams = new URLSearchParams();
  embedUrlParams.set('theme', theme);
  embedUrlParams.set('limit', String(limit));
  if (county) embedUrlParams.set('county', county);
  if (cleanTag) embedUrlParams.set('site', cleanTag);

  const iframeSrc = `${origin}/embed?${embedUrlParams.toString()}`;

  const iframeSnippet = `<!-- Kenya Senior Schools Directory Widget -->
<iframe
  src="${iframeSrc}"
  title="Kenya Senior Schools Finder"
  width="100%"
  height="${height}"
  style="width:100%;max-width:100%;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;display:block;"
  loading="lazy"
  referrerpolicy="no-referrer-when-downgrade"
></iframe>`;

  const scriptSnippet = `<!-- Kenya Schools Finder — Auto-Sizing WordPress & HTML Widget -->
<div
  id="kenya-schools-widget"
  data-theme="${theme}"
  data-county="${county}"
  data-limit="${limit}"
  data-height="${height}"
  data-site="${cleanTag}"
></div>
<script async src="${origin}/embed.js"></script>`;

  const wpShortcodeSnippet = `<?php
// Add to your WordPress theme functions.php or Code Snippets plugin, then use [kenya_schools] in any post or page
function kenya_schools_finder_shortcode( $atts ) {
    $a = shortcode_atts( array(
        'county' => '${county}',
        'theme'  => '${theme}',
        'limit'  => '${limit}',
        'height' => '${height}',
    ), $atts );

    $host = parse_url( home_url(), PHP_URL_HOST );
    $src  = add_query_arg( array(
        'theme'     => sanitize_text_field( $a['theme'] ),
        'county'    => sanitize_text_field( $a['county'] ),
        'limit'     => absint( $a['limit'] ),
        'embedHost' => $host,
        'site'      => $host,
    ), '${origin}/embed' );

    return '<iframe src="' . esc_url( $src ) . '" title="Kenya Senior Schools Finder" width="100%" height="' . absint( $a['height'] ) . '" style="width:100%;max-width:100%;border:1px solid #e2e8f0;border-radius:14px;display:block;" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe>';
}
add_shortcode( 'kenya_schools', 'kenya_schools_finder_shortcode' );`;

  const activeSnippet =
    snippetTab === 'iframe'
      ? iframeSnippet
      : snippetTab === 'script'
        ? scriptSnippet
        : wpShortcodeSnippet;

  const handleCopySnippet = async () => {
    try {
      await navigator.clipboard.writeText(activeSnippet);
      setCopiedTab(snippetTab);
      setTimeout(() => setCopiedTab(null), 1800);
      trackEmbedEvent({
        eventType: 'embed_snippet_copied',
        host: cleanTag || (typeof window !== 'undefined' ? window.location.host : 'generator'),
        platform: snippetTab === 'wp-shortcode' ? 'wordpress' : platform,
        county,
        theme,
        siteTag: cleanTag,
      });
    } catch {
      // clipboard denied
    }
  };

  const handleRegisterEmbed = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !user.emailVerified) return;

    const trimmedName = siteName.trim().slice(0, 100);
    const trimmedDomain = cleanTag || siteDomain.trim().slice(0, 160);
    if (trimmedName.length < 2 || trimmedDomain.length < 3) {
      setSaveError('Enter both a site name and website domain (e.g., example.co.ke).');
      return;
    }

    setSaving(true);
    setSaveError('');
    setSaveMessage('');
    const widgetId = generateSafeId('emb');
    try {
      await setDoc(doc(db, 'embedWidgets', widgetId), {
        widgetId,
        ownerUid: user.uid,
        siteName: trimmedName,
        siteDomain: trimmedDomain,
        platform,
        theme,
        county,
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setSaveMessage(`Registered "${trimmedName}" (${trimmedDomain}) and synced to Admin.`);
      setSiteName('');
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to save widget.');
      handleFirestoreError(err, OperationType.CREATE, `embedWidgets/${widgetId}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteWidget = async (widgetId: string) => {
    try {
      await deleteDoc(doc(db, 'embedWidgets', widgetId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `embedWidgets/${widgetId}`);
    }
  };

  return (
    <section className="space-y-6 min-w-0">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-8 space-y-3">
        <p className="text-xs font-mono uppercase tracking-wider text-emerald-800 dark:text-emerald-400 font-semibold">
          WordPress & HTML Embed Generator
        </p>
        <h1 className="text-2xl sm:text-3xl font-display font-bold text-slate-900 dark:text-slate-50">
          Embed Kenya Senior Schools on Your Website
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-300 max-w-3xl leading-relaxed">
          Paste a lightweight, mobile-responsive school finder into WordPress (Custom HTML block,
          Elementor, or shortcode) or any standard HTML page. All embedded loads, searches, and school
          clicks automatically report into the Super Admin telemetry console.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Configuration + Copy Snippets */}
        <div className="lg:col-span-7 min-w-0 space-y-5">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Code2 className="w-4 h-4 text-emerald-800 dark:text-emerald-400" />
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                1. Customize Your Widget
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Target Platform
                </label>
                <select
                  value={platform}
                  onChange={(e) => setPlatform(e.target.value as 'wordpress' | 'html' | 'other')}
                  className="w-full px-3 py-2.5 min-h-[42px] bg-[#F8F7F4] dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                >
                  <option value="wordpress">WordPress (Block / Elementor / PHP)</option>
                  <option value="html">Standard HTML / Static Site</option>
                  <option value="other">Wix / Blogger / Other CMS</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Default County Filter
                </label>
                <select
                  value={county}
                  onChange={(e) => setCounty(e.target.value)}
                  className="w-full px-3 py-2.5 min-h-[42px] bg-[#F8F7F4] dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                >
                  <option value="">All 47 Counties</option>
                  {(meta?.counties ?? []).map((c) => (
                    <option key={c.county} value={c.county}>
                      {toTitleCase(c.county)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Color Theme
                </label>
                <select
                  value={theme}
                  onChange={(e) => setTheme(e.target.value as 'light' | 'dark' | 'auto')}
                  className="w-full px-3 py-2.5 min-h-[42px] bg-[#F8F7F4] dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                >
                  <option value="light">Light Theme</option>
                  <option value="dark">Dark Theme</option>
                  <option value="auto">Auto (Match Visitor Device)</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Widget Height & Results
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={height}
                    onChange={(e) => setHeight(Number(e.target.value))}
                    aria-label="Widget Height"
                    className="w-full px-2.5 py-2.5 min-h-[42px] bg-[#F8F7F4] dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    <option value={480}>480 px</option>
                    <option value={560}>560 px</option>
                    <option value={680}>680 px</option>
                  </select>
                  <select
                    value={limit}
                    onChange={(e) => setLimit(Number(e.target.value))}
                    aria-label="Schools per page"
                    className="w-full px-2.5 py-2.5 min-h-[42px] bg-[#F8F7F4] dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  >
                    <option value={5}>5 / page</option>
                    <option value={8}>8 / page</option>
                    <option value={12}>12 / page</option>
                  </select>
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Your Website Domain (tagged in Admin analytics)
                </label>
                <input
                  type="text"
                  value={siteDomain}
                  onChange={(e) => setSiteDomain(e.target.value)}
                  placeholder="e.g. kenyablog.co.ke or schoolportal.ac.ke"
                  className="w-full px-3 py-2.5 min-h-[42px] bg-[#F8F7F4] dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg font-mono text-xs"
                />
              </div>
            </div>
          </div>

          {/* Code Output Tabs */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                2. Copy &amp; Paste Embed Code
              </h2>

              <button
                type="button"
                onClick={handleCopySnippet}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-semibold bg-emerald-900 text-white rounded-lg hover:bg-emerald-950"
              >
                {copiedTab === snippetTab ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copiedTab === snippetTab ? 'Copied Code!' : 'Copy Code'}
              </button>
            </div>

            <div className="inline-flex flex-wrap p-1 bg-slate-100 dark:bg-slate-800 rounded-xl gap-1">
              <button
                type="button"
                onClick={() => setSnippetTab('iframe')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                  snippetTab === 'iframe'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                WordPress &amp; HTML &lt;iframe&gt;
              </button>
              <button
                type="button"
                onClick={() => setSnippetTab('script')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                  snippetTab === 'script'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                HTML + JS Loader (/embed.js)
              </button>
              <button
                type="button"
                onClick={() => setSnippetTab('wp-shortcode')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                  snippetTab === 'wp-shortcode'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                WordPress [kenya_schools] Shortcode
              </button>
            </div>

            <pre className="bg-slate-950 text-slate-100 text-[11px] font-mono p-4 rounded-xl overflow-x-auto border border-slate-800 leading-relaxed">
              {activeSnippet}
            </pre>

            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              In WordPress Gutenberg, add a <strong>Custom HTML</strong> block and paste the{' '}
              <code>&lt;iframe&gt;</code> or <code>&lt;script&gt;</code> snippet directly.
            </p>
          </div>

          {/* Optional Persistent Site Registration (Synced to Firestore & Admin) */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-emerald-800 dark:text-emerald-400" />
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Register Site Embed with Admin
                </h2>
              </div>
              {!user && (
                <button
                  type="button"
                  onClick={() => onNavigate('/developer')}
                  className="text-xs font-semibold text-emerald-800 dark:text-emerald-400 hover:underline"
                >
                  Sign In to Register →
                </button>
              )}
            </div>

            {user && user.emailVerified ? (
              <form onSubmit={handleRegisterEmbed} className="space-y-3">
                {saveError && (
                  <div className="p-2.5 text-xs bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-red-800 dark:text-red-200 rounded-lg">
                    {saveError}
                  </div>
                )}
                {saveMessage && (
                  <div className="p-2.5 text-xs bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 rounded-lg">
                    {saveMessage}
                  </div>
                )}
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={100}
                    value={siteName}
                    onChange={(e) => setSiteName(e.target.value)}
                    placeholder="Site Label (e.g. Kenya Education News WP)"
                    className="flex-1 px-3 py-2.5 min-h-[42px] text-xs bg-[#F8F7F4] dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[42px] text-xs font-semibold bg-emerald-900 text-white rounded-lg hover:bg-emerald-950 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {saving ? 'Saving...' : 'Save Site'}
                  </button>
                </div>

                {savedWidgets.length > 0 && (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    {savedWidgets.map((w) => (
                      <div
                        key={w.widgetId}
                        className="p-3 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {w.siteName}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {w.siteDomain} · {w.platform} · {w.county || 'ALL COUNTIES'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteWidget(w.widgetId)}
                          aria-label={`Remove ${w.siteName}`}
                          className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </form>
            ) : (
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Any WordPress or HTML embed works right away without signing in—live embed visits and
                searches are logged automatically. Sign in if you also want to save named site records
                under your developer account.
              </p>
            )}
          </div>
        </div>

        {/* Live Widget Preview */}
        <div className="lg:col-span-5 min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Live Embed Preview
            </span>
            <a
              href={iframeSrc}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 dark:text-emerald-400 hover:underline"
            >
              Open Standalone
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          <iframe
            key={iframeSrc}
            src={iframeSrc}
            title="Live Kenya Senior Schools Widget Preview"
            width="100%"
            height={height}
            className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F8F7F4] dark:bg-slate-950"
          />
        </div>
      </div>
    </section>
  );
};
