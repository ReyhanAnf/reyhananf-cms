import AdminJS, { ComponentLoader, ValidationError } from 'adminjs';
import { Adapter, Database, Resource } from '@adminjs/sql';
import AdminJSExpress from '@adminjs/express';
import bcrypt from 'bcryptjs';
import expressMySqlSession from 'express-mysql-session';
import session from 'express-session';
import path from 'node:path';
import { ROOT_DIR, config } from '../config.js';
import { dbConfig, query } from '../db.js';
import {
  isSafeHttpUrl,
  sanitizeArticleHtml,
  sha256Hex,
  slugify,
} from '../lib/sanitize.js';
import { renderCustomLogin } from './loginTemplate.js';

AdminJS.registerAdapter({ Database, Resource });

const MySQLStore = expressMySqlSession(session);
let sessionStoreInstance = null;

function getSessionStore() {
  if (!sessionStoreInstance) {
    sessionStoreInstance = new MySQLStore({
      host: dbConfig.host,
      port: dbConfig.port,
      user: dbConfig.user,
      password: dbConfig.password,
      database: dbConfig.database,
      createDatabaseTable: true,
    });
  }
  return sessionStoreInstance;
}

export const componentLoader = new ComponentLoader();
export const Components = {
  TinyMceEditor: componentLoader.add(
    'TinyMceEditor',
    path.join(ROOT_DIR, 'src/admin/components/TinyMceEditor')
  ),
  MarkdownEditor: componentLoader.add(
    'MarkdownEditor',
    path.join(ROOT_DIR, 'src/admin/components/MarkdownEditor')
  ),
  ImageUploadField: componentLoader.add(
    'ImageUploadField',
    path.join(ROOT_DIR, 'src/admin/components/ImageUploadField')
  ),
  PublishDashboard: componentLoader.add(
    'PublishDashboard',
    path.join(ROOT_DIR, 'src/admin/components/PublishDashboard')
  ),
  SmartForm: componentLoader.add(
    'SmartForm',
    path.join(ROOT_DIR, 'src/admin/components/SmartForm')
  ),
  SmartList: componentLoader.add(
    'SmartList',
    path.join(ROOT_DIR, 'src/admin/components/SmartList')
  ),
  SmartShow: componentLoader.add(
    'SmartShow',
    path.join(ROOT_DIR, 'src/admin/components/SmartShow')
  ),
  ChangePassword: componentLoader.add(
    'ChangePassword',
    path.join(ROOT_DIR, 'src/admin/components/ChangePasswordPage')
  ),
  ShortLinks: componentLoader.add(
    'ShortLinks',
    path.join(ROOT_DIR, 'src/admin/components/ShortLinksPage')
  ),
  SkillsRegistryView: componentLoader.add(
    'SkillsRegistryView',
    path.join(ROOT_DIR, 'src/admin/components/SkillsRegistryView')
  ),
  ProfileSettings: componentLoader.add(
    'ProfileSettings',
    path.join(ROOT_DIR, 'src/admin/components/ProfileSettingsPage')
  ),
  Analytics: componentLoader.add(
    'Analytics',
    path.join(ROOT_DIR, 'src/admin/components/AnalyticsPage')
  ),
  VaultPage: componentLoader.add(
    'VaultPage',
    path.join(ROOT_DIR, 'src/admin/components/VaultPage')
  ),
  IdeasPage: componentLoader.add(
    'IdeasPage',
    path.join(ROOT_DIR, 'src/admin/components/IdeasPage')
  ),
  SpecStudioPage: componentLoader.add(
    'SpecStudioPage',
    path.join(ROOT_DIR, 'src/admin/components/SpecStudioPage')
  ),
  SidebarNav: componentLoader.override(
    'Sidebar',
    path.join(ROOT_DIR, 'src/admin/components/SidebarNav')
  ),
};

function sanitizePayloadHooks(resourceName) {
  const hasSlug = resourceName === 'projects' || resourceName === 'articles' || resourceName === 'skills';

  return {
    before: async (request) => {
      if (!request.payload) return request;

      if (hasSlug) {
        const sourceTitle = resourceName === 'skills' ? request.payload.name : request.payload.title;
        if (sourceTitle && !request.payload.slug) {
          request.payload.slug = slugify(sourceTitle);
        }
      } else {
        delete request.payload.slug;
      }

      if (resourceName === 'articles' && typeof request.payload.content_html === 'string') {
        request.payload.content_html = sanitizeArticleHtml(request.payload.content_html);
      }

      if (resourceName === 'projects' && request.payload.gallery !== undefined) {
        const rawGal = request.payload.gallery;
        if (typeof rawGal === 'string') {
          try {
            const parsed = rawGal.trim() ? JSON.parse(rawGal) : [];
            request.payload.gallery = JSON.stringify(Array.isArray(parsed) ? parsed : []);
          } catch {
            request.payload.gallery = '[]';
          }
        } else if (Array.isArray(rawGal)) {
          request.payload.gallery = JSON.stringify(rawGal);
        } else {
          request.payload.gallery = '[]';
        }
      }

      if (resourceName === 'design_refs') {
        if (request.payload.source_url && !isSafeHttpUrl(request.payload.source_url)) {
          throw new ValidationError({
            source_url: { message: 'Source URL must start with http:// or https://' },
          });
        }
        if (request.payload.attachments !== undefined) {
          const rawAtt = request.payload.attachments;
          if (typeof rawAtt === 'string') {
            try {
              const parsed = rawAtt.trim() ? JSON.parse(rawAtt) : [];
              request.payload.attachments = JSON.stringify(Array.isArray(parsed) ? parsed : []);
            } catch {
              request.payload.attachments = '[]';
            }
          } else if (Array.isArray(rawAtt)) {
            request.payload.attachments = JSON.stringify(rawAtt);
          } else {
            request.payload.attachments = '[]';
          }
        }
      }

      for (const field of ['live_url', 'repo_url']) {
        if (field in request.payload && request.payload[field] && !isSafeHttpUrl(request.payload[field])) {
          throw new ValidationError({
            [field]: { message: 'URL must start with http:// or https://' },
          });
        }
      }

      if (resourceName === 'skills') {
        if (typeof request.payload.skill_md === 'string' && !request.payload.checksum_sha256) {
          request.payload.checksum_sha256 = sha256Hex(request.payload.skill_md);
        }
      } else {
        delete request.payload.checksum_sha256;
      }

      return request;
    },
  };
}

const useSecureCookie = config.isProd && config.cmsBaseUrl.startsWith('https://');

export function createSessionMiddleware() {
  return session({
    name: 'reyhananf_cms_sid',
    store: getSessionStore(),
    secret: config.sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: useSecureCookie,
      maxAge: 1000 * 60 * 60 * 24 * 7,
    },
  });
}

export async function createAdminRouter() {
  const db = await new Adapter('mysql2', {
    host: dbConfig.host,
    port: dbConfig.port,
    user: dbConfig.user,
    password: dbConfig.password,
    database: dbConfig.database,
  }).init();

  const adminJs = new AdminJS({
    rootPath: '/admin',
    componentLoader,
    assets: {
      styles: ['/brand/admin-theme.css?v=19'],
    },
    branding: {
      companyName: 'reyhananf.web.id',
      logo: '/brand/logo.svg',
      favicon: '/brand/logo.svg',
      withMadeWithLove: false,
      theme: {
        colors: {
          primary100: '#155eef',
          primary80: '#3574f2',
          primary60: '#5e90f5',
          primary40: '#9bbbf9',
          primary20: '#e2eeff',
          accent: '#155eef',
          love: '#155eef',
          grey100: '#10151e',
          grey80: '#303948',
          grey60: '#4d586b',
          grey40: '#8a95a8',
          grey20: '#dde2ea',
          filterBg: '#f5f7fa',
          hoverBg: '#edf1f6',
          container: '#fdfeff',
          bg: '#f5f7fa',
          inputBorder: '#dde2ea',
          border: '#dde2ea',
          bck: '#f5f7fa',
        },
        font: '"Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif',
      },
    },
    dashboard: {
      component: Components.PublishDashboard,
    },
    pages: {
      analytics: {
        label: 'Analytics',
        icon: 'BarChart',
        component: Components.Analytics,
      },
      vault: {
        label: 'Prompt & Snippet Vault',
        icon: 'Code',
        component: Components.VaultPage,
      },
      ideas: {
        label: 'Idea Vault',
        icon: 'Lightbulb',
        component: Components.IdeasPage,
      },
      specs: {
        label: 'Spec Studio',
        icon: 'Layers',
        component: Components.SpecStudioPage,
      },
      profile: {
        label: 'Profile Settings',
        icon: 'User',
        component: Components.ProfileSettings,
      },
      shortLinks: {
        label: 'Link Shortener',
        icon: 'Link',
        component: Components.ShortLinks,
      },
      changePassword: {
        label: 'Change Password',
        icon: 'Lock',
        component: Components.ChangePassword,
      },
    },
    resources: [
      {
        resource: db.table('projects'),
        options: {
          navigation: { name: 'Portfolio', icon: 'Briefcase' },
          properties: {
            created_at: { isVisible: { edit: false, list: false, show: true } },
            updated_at: { isVisible: { edit: false, list: true, show: true } },
            summary: { type: 'textarea' },
            gallery: { isVisible: { edit: false, list: false, show: false } },
            cover_image: { components: { edit: Components.ImageUploadField } },
            kind: {
              availableValues: [
                { value: 'work', label: 'Selected Work' },
                { value: 'playground', label: 'Playground' },
              ],
            },
            status: {
              availableValues: [
                { value: 'draft', label: 'Draft' },
                { value: 'published', label: 'Published' },
              ],
            },
          },
          actions: {
            list: { component: Components.SmartList, hideActionHeader: true },
            show: { component: Components.SmartShow, hideActionHeader: true },
            new: { ...sanitizePayloadHooks('projects'), component: Components.SmartForm, hideActionHeader: true },
            edit: { ...sanitizePayloadHooks('projects'), component: Components.SmartForm, hideActionHeader: true },
          },
        },
      },
      {
        resource: db.table('articles'),
        options: {
          navigation: { name: 'Content', icon: 'FileText' },
          properties: {
            created_at: { isVisible: { edit: false, list: false, show: true } },
            updated_at: { isVisible: { edit: false, list: true, show: true } },
            excerpt: { type: 'textarea' },
            cover_image: { components: { edit: Components.ImageUploadField } },
            content_html: { components: { edit: Components.TinyMceEditor } },
            status: {
              availableValues: [
                { value: 'draft', label: 'Draft' },
                { value: 'published', label: 'Published' },
              ],
            },
          },
          actions: {
            list: { component: Components.SmartList, hideActionHeader: true },
            show: { component: Components.SmartShow, hideActionHeader: true },
            new: { ...sanitizePayloadHooks('articles'), component: Components.SmartForm, hideActionHeader: true },
            edit: { ...sanitizePayloadHooks('articles'), component: Components.SmartForm, hideActionHeader: true },
          },
        },
      },
      {
        resource: db.table('design_refs'),
        options: {
          navigation: { name: 'Content', icon: 'FileText' },
          properties: {
            created_at: { isVisible: { edit: false, list: false, show: true } },
            updated_at: { isVisible: { edit: false, list: true, show: true } },
            notes: { type: 'textarea' },
            attachments: { isVisible: { edit: false, list: false, show: false } },
            screenshot_image: { components: { edit: Components.ImageUploadField } },
            status: {
              availableValues: [
                { value: 'draft', label: 'Draft' },
                { value: 'published', label: 'Published' },
              ],
            },
          },
          actions: {
            list: { component: Components.SmartList, hideActionHeader: true },
            show: { component: Components.SmartShow, hideActionHeader: true },
            new: { ...sanitizePayloadHooks('design_refs'), component: Components.SmartForm, hideActionHeader: true },
            edit: { ...sanitizePayloadHooks('design_refs'), component: Components.SmartForm, hideActionHeader: true },
          },
        },
      },
      {
        resource: db.table('skills'),
        options: {
          navigation: { name: 'Skills', icon: 'Terminal' },
          properties: {
            created_at: { isVisible: { edit: false, list: false, show: true } },
            updated_at: { isVisible: { edit: false, list: true, show: true } },
            download_count: { isVisible: { edit: false, list: true, show: true } },
            checksum_sha256: { isVisible: { edit: false, list: false, show: true } },
            summary: { type: 'textarea' },
            skill_md: { components: { edit: Components.MarkdownEditor } },
            status: {
              availableValues: [
                { value: 'draft', label: 'Draft' },
                { value: 'published', label: 'Published' },
              ],
            },
          },
          actions: {
            list: { component: Components.SkillsRegistryView, hideActionHeader: true },
            show: { component: Components.SmartShow, hideActionHeader: true },
            new: { ...sanitizePayloadHooks('skills'), component: Components.SmartForm, hideActionHeader: true },
            edit: { ...sanitizePayloadHooks('skills'), component: Components.SmartForm, hideActionHeader: true },
          },
        },
      },
      {
        resource: db.table('skill_platforms'),
        options: {
          navigation: { name: 'Skills', icon: 'Terminal' },
          actions: {
            list: { component: Components.SmartList, hideActionHeader: true },
          },
        },
      },
      {
        resource: db.table('skill_platform_map'),
        options: {
          navigation: { name: 'Skills', icon: 'Terminal' },
          actions: {
            list: { component: Components.SmartList, hideActionHeader: true },
          },
        },
      },
      {
        resource: db.table('publish_logs'),
        options: {
          navigation: { name: 'System', icon: 'Activity' },
          actions: {
            list: { component: Components.SmartList, hideActionHeader: true },
            new: { isAccessible: false },
            edit: { isAccessible: false },
            delete: { isAccessible: false },
          },
        },
      },
    ],
  });

  // Replace default AdminJS login screen with custom editorial login matching reyhananf.web.id
  adminJs.renderLogin = async (props = {}) =>
    renderCustomLogin({
      action: props.action || adminJs.options.loginPath,
      errorMessage: props.errorMessage || null,
      siteUrl: config.portfolioSiteUrl,
    });

  const router = AdminJSExpress.buildAuthenticatedRouter(
    adminJs,
    {
      authenticate: async (email, password) => {
        const rows = await query(
          `SELECT id, email, name, password_hash FROM users WHERE LOWER(email) = LOWER(?) LIMIT 1`,
          [String(email || '').trim()]
        );
        if (!rows.length) return null;
        const user = rows[0];
        const ok = await bcrypt.compare(String(password || ''), user.password_hash);
        if (!ok) return null;
        return { id: user.id, email: user.email, name: user.name };
      },
      cookieName: 'reyhananf_cms_sid',
      cookiePassword: config.sessionSecret,
      maxRetries: { count: 8, duration: 60 },
    },
    null,
    {
      store: getSessionStore(),
      secret: config.sessionSecret,
      resave: false,
      saveUninitialized: false,
      name: 'reyhananf_cms_sid',
      cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: useSecureCookie,
        maxAge: 1000 * 60 * 60 * 24 * 7,
      },
    }
  );

  return { adminJs, router };
}
