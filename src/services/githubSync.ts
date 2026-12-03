import type {
  Category,
  GitHubSyncConfig,
  LedgerBackupPayload,
  Transaction,
} from '../types/ledger';

export interface GitHubSyncResult {
  mergedPayload: LedgerBackupPayload;
  sha: string;
  pulledTransactions: number;
  totalTransactions: number;
  syncedAt: string;
  createdRemote: boolean;
  pushedChanges: boolean;
  pulledChanges: boolean;
}

function canonicalPayloadKey(payload: LedgerBackupPayload): string {
  const categories = [...(payload.categories ?? [])]
    .map((c) => ({
      id: c.id,
      type: c.type,
      name: c.name,
      icon: c.icon,
      color: c.color,
      subcategories: [...(c.subcategories ?? [])],
      order: c.order,
      updatedAt: c.updatedAt ?? '',
    }))
    .sort((a, b) => a.id.localeCompare(b.id));

  const transactions = [...(payload.transactions ?? [])]
    .map((tx) => ({
      id: tx.id,
      date: tx.date,
      type: tx.type,
      amount: tx.amount,
      currency: tx.currency,
      categoryId: tx.categoryId,
      subcategory: tx.subcategory,
      note: tx.note ?? '',
      createdAt: tx.createdAt,
      updatedAt: tx.updatedAt,
      deleted: Boolean(tx.deleted),
    }))
    .sort((a, b) => a.id.localeCompare(b.id));

  return JSON.stringify({ categories, transactions });
}

export function areLedgerPayloadsEqual(
  a: LedgerBackupPayload,
  b: LedgerBackupPayload,
): boolean {
  return canonicalPayloadKey(a) === canonicalPayloadKey(b);
}

export function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function base64ToUtf8(base64: string): string {
  const cleaned = base64.replace(/\s+/g, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8').decode(bytes);
}

export function mergeLedgerData(
  local: LedgerBackupPayload,
  remote: LedgerBackupPayload,
): LedgerBackupPayload {
  // Merge Transactions with Last-Write-Wins (LWW) using updatedAt, preserving tombstones
  const txMap = new Map<string, Transaction>();
  for (const tx of remote.transactions ?? []) {
    txMap.set(tx.id, tx);
  }
  for (const localTx of local.transactions ?? []) {
    const remoteTx = txMap.get(localTx.id);
    if (!remoteTx) {
      txMap.set(localTx.id, localTx);
    } else {
      const localTime = Date.parse(localTx.updatedAt || localTx.createdAt || '') || 0;
      const remoteTime = Date.parse(remoteTx.updatedAt || remoteTx.createdAt || '') || 0;
      if (localTime >= remoteTime) {
        txMap.set(localTx.id, localTx);
      }
    }
  }

  // Merge Categories with LWW + subcategory union so neither device loses custom subcategories
  const catMap = new Map<string, Category>();
  for (const c of remote.categories ?? []) {
    catMap.set(c.id, { ...c, subcategories: [...c.subcategories] });
  }
  for (const localCat of local.categories ?? []) {
    const remoteCat = catMap.get(localCat.id);
    if (!remoteCat) {
      catMap.set(localCat.id, {
        ...localCat,
        subcategories: [...localCat.subcategories],
      });
    } else {
      const localTime = Date.parse(localCat.updatedAt || '') || 0;
      const remoteTime = Date.parse(remoteCat.updatedAt || '') || 0;
      const winner = localTime >= remoteTime ? localCat : remoteCat;
      const loser = localTime >= remoteTime ? remoteCat : localCat;
      const mergedSubs = Array.from(
        new Set([...winner.subcategories, ...loser.subcategories]),
      );
      catMap.set(localCat.id, {
        ...winner,
        subcategories: mergedSubs,
      });
    }
  }

  const mergedCategories = Array.from(catMap.values()).sort(
    (a, b) => a.order - b.order,
  );
  const mergedTransactions = Array.from(txMap.values()).sort((a, b) =>
    b.date.localeCompare(a.date),
  );

  return {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    categories: mergedCategories,
    transactions: mergedTransactions,
  };
}

function buildContentsUrl(config: GitHubSyncConfig): string {
  const owner = encodeURIComponent(config.owner.trim());
  const repo = encodeURIComponent(config.repo.trim());
  const cleanPath = config.path
    .trim()
    .replace(/^\/+/, '')
    .split('/')
    .map(encodeURIComponent)
    .join('/');
  return `https://api.github.com/repos/${owner}/${repo}/contents/${cleanPath}`;
}

function githubHeaders(token: string): HeadersInit {
  return {
    Authorization: `Bearer ${token.trim()}`,
    Accept: 'application/vnd.github+json',
  };
}

interface GitHubContentGetResponse {
  sha: string;
  content: string;
  encoding: string;
}

interface GitHubContentPutResponse {
  content: { sha: string };
}

async function fetchRemoteFile(
  config: GitHubSyncConfig,
): Promise<{ exists: false } | { exists: true; sha: string; payload: LedgerBackupPayload }> {
  const baseUrl = buildContentsUrl(config);
  const url = `${baseUrl}?ref=${encodeURIComponent(config.branch.trim() || 'main')}`;
  const res = await fetch(url, {
    method: 'GET',
    headers: githubHeaders(config.token),
    cache: 'no-store',
  });

  if (res.status === 404) {
    return { exists: false };
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`GitHub GET failed (${res.status}): ${errText || res.statusText}`);
  }

  const data = (await res.json()) as GitHubContentGetResponse;
  const decoded = base64ToUtf8(data.content || '');
  const parsed = JSON.parse(decoded) as LedgerBackupPayload;
  return {
    exists: true,
    sha: data.sha,
    payload: parsed,
  };
}

async function putRemoteFile(
  config: GitHubSyncConfig,
  payload: LedgerBackupPayload,
  sha?: string,
): Promise<Response> {
  const url = buildContentsUrl(config);
  const body: Record<string, string> = {
    message: `chore(sync): update ledger (${new Date().toISOString()})`,
    content: utf8ToBase64(JSON.stringify(payload, null, 2)),
    branch: config.branch.trim() || 'main',
  };
  if (sha) {
    body.sha = sha;
  }

  return fetch(url, {
    method: 'PUT',
    headers: {
      ...githubHeaders(config.token),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}

export async function testGitHubConnection(
  config: GitHubSyncConfig,
): Promise<{ ok: boolean; message: string }> {
  if (!config.owner.trim() || !config.repo.trim() || !config.token.trim()) {
    return {
      ok: false,
      message: 'Please fill in Owner, Private Repo, and Personal Access Token.',
    };
  }
  const owner = encodeURIComponent(config.owner.trim());
  const repo = encodeURIComponent(config.repo.trim());
  const res = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
    method: 'GET',
    headers: githubHeaders(config.token),
    cache: 'no-store',
  });
  if (!res.ok) {
    const msg =
      res.status === 401
        ? 'Invalid or expired Personal Access Token.'
        : res.status === 404
          ? 'Repository not found or token lacks access.'
          : `GitHub returned HTTP ${res.status}.`;
    return { ok: false, message: msg };
  }
  const info = (await res.json()) as {
    full_name: string;
    private: boolean;
    permissions?: { push?: boolean };
  };
  if (!info.private) {
    return {
      ok: false,
      message: `Warning: ${info.full_name} is PUBLIC. Please use a PRIVATE repository for financial data.`,
    };
  }
  return {
    ok: true,
    message: `Connected to private repo ${info.full_name}.`,
  };
}

export async function syncWithGitHub(
  config: GitHubSyncConfig,
  localPayload: LedgerBackupPayload,
): Promise<GitHubSyncResult> {
  if (!config.owner.trim() || !config.repo.trim() || !config.token.trim()) {
    throw new Error('GitHub sync is not configured yet.');
  }

  const attemptSync = async (): Promise<GitHubSyncResult> => {
    const remote = await fetchRemoteFile(config);
    const merged = remote.exists
      ? mergeLedgerData(localPayload, remote.payload)
      : mergeLedgerData(localPayload, {
          schemaVersion: 1,
          exportedAt: '',
          categories: [],
          transactions: [],
        });
    const pulledTransactions = remote.exists
      ? remote.payload.transactions?.length ?? 0
      : 0;
    const pulledChanges = !areLedgerPayloadsEqual(localPayload, merged);

    // Avoid empty commits on GitHub when remote already matches merged state
    if (remote.exists && areLedgerPayloadsEqual(merged, remote.payload)) {
      return {
        mergedPayload: merged,
        sha: remote.sha,
        pulledTransactions,
        totalTransactions: merged.transactions.filter((t) => !t.deleted).length,
        syncedAt: new Date().toISOString(),
        createdRemote: false,
        pushedChanges: false,
        pulledChanges,
      };
    }

    const putRes = await putRemoteFile(
      config,
      merged,
      remote.exists ? remote.sha : undefined,
    );

    if (putRes.status === 409) {
      throw new Error('CONFLICT_409');
    }
    if (!putRes.ok) {
      const errText = await putRes.text().catch(() => '');
      throw new Error(
        `GitHub PUT failed (${putRes.status}): ${errText || putRes.statusText}`,
      );
    }

    const putData = (await putRes.json()) as GitHubContentPutResponse;
    return {
      mergedPayload: merged,
      sha: putData.content.sha,
      pulledTransactions,
      totalTransactions: merged.transactions.filter((t) => !t.deleted).length,
      syncedAt: new Date().toISOString(),
      createdRemote: !remote.exists,
      pushedChanges: true,
      pulledChanges,
    };
  };

  try {
    return await attemptSync();
  } catch (err) {
    if (err instanceof Error && err.message === 'CONFLICT_409') {
      // Retry once after re-fetching & re-merging
      return await attemptSync();
    }
    throw err;
  }
}
