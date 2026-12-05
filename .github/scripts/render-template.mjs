import { readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const FOOTER = "🤖 Lalit's agent";
export const FIRST_TIME_ASSOCIATIONS = new Set(['FIRST_TIME_CONTRIBUTOR', 'FIRST_TIMER']);

const SCRIPT_DIR = fileURLToPath(new URL('.', import.meta.url));
export const DEFAULT_TEMPLATES_DIR = join(SCRIPT_DIR, '../comment-templates');
export const DEFAULT_PLUGINS_FILE = join(SCRIPT_DIR, '../../.bb/plugins.json');

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseScalar(rawValue) {
  const value = rawValue.trim();
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (value.startsWith('[') && value.endsWith(']')) {
    return value
      .slice(1, -1)
      .split(',')
      .map((item) => item.trim().replace(/^["']|["']$/g, ''))
      .filter(Boolean);
  }
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1);
  }
  return value;
}

export function parseFrontmatter(raw) {
  const normalized = raw.replace(/\r\n/g, '\n');
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n+([\s\S]*)$/);
  if (!match) {
    throw new Error('Template is missing valid YAML frontmatter delimited by ---');
  }
  const [, header, rest] = match;
  const meta = {};
  for (const line of header.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const sep = trimmed.indexOf(':');
    if (sep === -1) {
      throw new Error(`Invalid frontmatter line: ${line}`);
    }
    const key = trimmed.slice(0, sep).trim();
    const rawVal = trimmed.slice(sep + 1);
    meta[key] = parseScalar(rawVal);
  }
  return { meta, body: rest.trimEnd() };
}

export function loadTemplate(id, templatesDir = DEFAULT_TEMPLATES_DIR) {
  const filePath = join(templatesDir, `${id}.md`);
  const raw = readFileSync(filePath, 'utf8');
  const { meta, body } = parseFrontmatter(raw);
  if (meta.id !== id) {
    throw new Error(`Template ${filePath} frontmatter id "${meta.id}" does not match filename "${id}"`);
  }
  return { id, meta, body, path: filePath };
}

export function listTemplates(templatesDir = DEFAULT_TEMPLATES_DIR) {
  const entries = readdirSync(templatesDir)
    .filter((name) => name.endsWith('.md') && name.toLowerCase() !== 'readme.md')
    .sort();
  return entries.map((name) => loadTemplate(basename(name, '.md'), templatesDir));
}

export function loadPlugins(pluginsFile = DEFAULT_PLUGINS_FILE) {
  const index = JSON.parse(readFileSync(pluginsFile, 'utf8'));
  return (index.plugins || []).map((entry) => {
    const dir = String(entry.source || '').replace(/^\.\//, '').replace(/\/+$/, '');
    return {
      name: entry.name,
      source: entry.source,
      prefix: `${dir}/`,
    };
  });
}

export function shouldSkipActor({ login, type, owner } = {}) {
  if (!login || typeof login !== 'string') return true;
  if (type === 'Bot' || login.toLowerCase().endsWith('[bot]')) return true;
  if (owner && login.toLowerCase() === String(owner).toLowerCase()) return true;
  return false;
}

export function hasBareOwnerMention(text, ownerHandle = 'lalitjeevanrao') {
  if (!text) return false;
  if (/(^|[^\w])@lalit\b/i.test(text)) return true;
  if (ownerHandle) {
    const ownerPattern = new RegExp(`(^|[^\\w])@${escapeRegExp(ownerHandle)}\\b`, 'i');
    if (ownerPattern.test(text)) return true;
  }
  return false;
}

export function extractLinkedIssue(prBody) {
  if (!prBody || typeof prBody !== 'string') return null;
  const cleaned = prBody
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/```[\s\S]*?```/g, '');
  const closingMatch = cleaned.match(/\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s+#(\d+)\b/i);
  if (closingMatch) return closingMatch[1];
  const bareMatch = cleaned.match(/(?:^|[\s(])#(\d+)\b/);
  return bareMatch ? bareMatch[1] : null;
}

export function parseIssueFormFields(issueBody) {
  const fields = new Map();
  if (!issueBody || typeof issueBody !== 'string') return fields;
  const normalized = issueBody.replace(/\r\n/g, '\n');
  const sections = normalized.split(/^###\s+/m);
  for (let i = 1; i < sections.length; i += 1) {
    const section = sections[i];
    const nl = section.indexOf('\n');
    if (nl === -1) continue;
    const heading = section.slice(0, nl).trim().toLowerCase();
    const value = section.slice(nl + 1).trim();
    if (value && value !== '_No response_') {
      fields.set(heading, value);
    }
  }
  return fields;
}

export function labelsFromIssue({ body = '', existingLabels = [], plugins = loadPlugins() } = {}) {
  const existing = new Set(
    existingLabels.map((item) => (typeof item === 'string' ? item : item?.name)).filter(Boolean),
  );
  const fields = parseIssueFormFields(body);
  const labels = [];
  const seen = new Set();
  const push = (label) => {
    if (label && !seen.has(label)) {
      seen.add(label);
      labels.push(label);
    }
  };

  const hasBugFormFields = fields.has('bb version') || fields.has('steps to reproduce');
  const hasFeatureFormFields = fields.has('problem') && fields.has('proposal');
  const isBug = existing.has('bug') || hasBugFormFields;
  const isFeature = existing.has('feature') || (!isBug && hasFeatureFormFields);

  if (isBug) push('bug');
  if (isFeature) push('feature');

  const pluginNames = new Map(plugins.map((p) => [p.name.toLowerCase(), p.name]));
  const formPlugin = fields.get('plugin');
  if (formPlugin) {
    const matched = pluginNames.get(formPlugin.trim().toLowerCase());
    if (matched) push(`plugin:${matched}`);
  }
  for (const p of plugins) {
    if (existing.has(`plugin:${p.name}`)) push(`plugin:${p.name}`);
  }

  const hasVersions = Boolean(fields.get('bb version') && fields.get('plugin version'));
  return { labels, isBug, hasVersions };
}

export function labelsFromPrFiles(files = [], plugins = loadPlugins()) {
  const matched = new Set();
  for (const item of files) {
    const rawPath = typeof item === 'string' ? item : item?.filename;
    if (!rawPath) continue;
    const normalized = String(rawPath).replace(/^\.?\//, '');
    for (const plugin of plugins) {
      if (normalized.startsWith(plugin.prefix)) {
        matched.add(`plugin:${plugin.name}`);
      }
    }
  }
  return plugins.map((p) => `plugin:${p.name}`).filter((label) => matched.has(label));
}

export function selectAutoTemplate({ eventName, authorAssociation } = {}) {
  if (eventName === 'issues') return 'auto-new-issue';
  if (eventName === 'pull_request_target' || eventName === 'pull_request') {
    if (FIRST_TIME_ASSOCIATIONS.has(authorAssociation)) {
      return 'auto-first-time-pr';
    }
    return 'auto-new-pr';
  }
  throw new Error(`Unsupported event for auto template: ${eventName}`);
}

function formatLabels(labels) {
  if (Array.isArray(labels)) {
    return labels.map((l) => String(l).trim()).filter(Boolean).join(', ');
  }
  return typeof labels === 'string' ? labels.trim() : '';
}

export function renderAutoTemplate(id, context = {}, templatesDir = DEFAULT_TEMPLATES_DIR) {
  const { body } = loadTemplate(id, templatesDir);
  const author = String(context.author || '').trim().replace(/^@/, '');
  if (!author) {
    throw new Error(`Missing author for template ${id}`);
  }
  const owner = context.owner || 'lalitjeevanrao';
  if (author.toLowerCase() === owner.toLowerCase() || author.toLowerCase() === 'lalit') {
    throw new Error(`Refusing to mention owner "${author}" with a bare @`);
  }

  let output = body.replaceAll('{author}', author);
  const labelText = formatLabels(context.labels);

  if (id === 'auto-new-issue') {
    if (labelText) {
      output = output.replaceAll('{labels}', labelText);
    } else {
      output = output.replace(/\s*Labelled \{labels\}\./g, '');
    }

    const showBugLine = Boolean(context.isBug) && !context.hasVersions;
    output = output.replace(/^\{if bug:\s*([^}]+)\}\n?/m, (_match, text) =>
      showBugLine ? `${text}\n` : '',
    );
  } else if (id === 'auto-new-pr') {
    const issue = context.issue ? String(context.issue).trim().replace(/^#/, '') : '';
    if (issue) {
      output = output.replaceAll('{issue}', issue);
    } else {
      output = output.replace(/\s*Linked #\{issue\}\./g, '');
    }

    if (labelText) {
      output = output.replaceAll('{labels}', labelText);
    } else {
      output = output.replace(/\s*Labelled \{labels\}\./g, '');
    }
  }

  output = output
    .split('\n')
    .map((line) => line.replace(/ {2,}/g, ' ').trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trimEnd();

  if (output.includes('{') || output.includes('}')) {
    throw new Error(`Unresolved placeholder in rendered ${id}: ${output}`);
  }
  if (!output.endsWith(`\n\n${FOOTER}`)) {
    throw new Error(`Rendered ${id} does not end with blank line and footer`);
  }
  if (hasBareOwnerMention(output, owner)) {
    throw new Error(`Rendered ${id} contains a bare @ mention for owner`);
  }
  return output;
}

export function renderTemplate(id, vars = {}, templatesDir = DEFAULT_TEMPLATES_DIR) {
  if (id.startsWith('auto-')) {
    return renderAutoTemplate(id, vars, templatesDir);
  }
  const { body } = loadTemplate(id, templatesDir);
  let output = body;
  for (const [key, value] of Object.entries(vars)) {
    if (value === undefined || value === null) continue;
    const token = key.startsWith('{') && key.endsWith('}') ? key : `{${key}}`;
    output = output.replaceAll(token, String(value));
  }
  const owner = vars.owner || 'lalitjeevanrao';
  if (hasBareOwnerMention(output, owner)) {
    throw new Error(`Rendered ${id} contains a bare @ mention for owner`);
  }
  return output;
}
