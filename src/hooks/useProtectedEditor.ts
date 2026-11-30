import { useCallback, useEffect, useMemo, useState } from 'react';

interface UseProtectedEditorOptions<T extends { id: string }> {
  collection: T[];
  normalize: (item: T) => T;
}

function stripAuditFields(item: Record<string, unknown>): string {
  const { createdAt: _c, updatedAt: _u, ...rest } = item;
  return JSON.stringify(rest);
}

export function useProtectedEditor<T extends { id: string }>({
  collection,
  normalize,
}: UseProtectedEditorOptions<T>) {
  const [draft, setDraft] = useState<T | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [baselineJson, setBaselineJson] = useState('');
  const [hasRemoteUpdate, setHasRemoteUpdate] = useState(false);
  const [wasDeletedRemotely, setWasDeletedRemotely] = useState(false);

  const serialize = useCallback(
    (item: T) => stripAuditFields(normalize(item) as unknown as Record<string, unknown>),
    [normalize],
  );

  const isDirty = useMemo(() => {
    if (!draft) return false;
    return serialize(draft) !== baselineJson;
  }, [draft, baselineJson, serialize]);

  const remoteRecord = useMemo(() => {
    if (!draft || isNew) return undefined;
    return collection.find((item) => item.id === draft.id);
  }, [collection, draft, isNew]);

  useEffect(() => {
    if (!draft || isNew) {
      setHasRemoteUpdate(false);
      setWasDeletedRemotely(false);
      return;
    }

    if (!remoteRecord) {
      setWasDeletedRemotely(true);
      setHasRemoteUpdate(false);
      return;
    }

    setWasDeletedRemotely(false);
    const incomingNormalized = normalize(remoteRecord);
    const incomingJson = serialize(incomingNormalized);

    if (incomingJson === baselineJson) {
      setHasRemoteUpdate(false);
      return;
    }

    if (!isDirty) {
      setDraft(incomingNormalized);
      setBaselineJson(incomingJson);
      setHasRemoteUpdate(false);
    } else {
      setHasRemoteUpdate(true);
    }
  }, [draft, isNew, remoteRecord, baselineJson, isDirty, normalize, serialize]);

  const openNew = useCallback(
    (initialItem: T) => {
      const normalized = normalize(initialItem);
      setIsNew(true);
      setDraft(normalized);
      setBaselineJson(serialize(normalized));
      setHasRemoteUpdate(false);
      setWasDeletedRemotely(false);
    },
    [normalize, serialize],
  );

  const openEdit = useCallback(
    (existingItem: T) => {
      const normalized = normalize(existingItem);
      setIsNew(false);
      setDraft(normalized);
      setBaselineJson(serialize(normalized));
      setHasRemoteUpdate(false);
      setWasDeletedRemotely(false);
    },
    [normalize, serialize],
  );

  const close = useCallback(() => {
    setDraft(null);
    setBaselineJson('');
    setHasRemoteUpdate(false);
    setWasDeletedRemotely(false);
  }, []);

  const acceptRemoteUpdate = useCallback(() => {
    if (!remoteRecord) return;
    const normalized = normalize(remoteRecord);
    setDraft(normalized);
    setBaselineJson(serialize(normalized));
    setHasRemoteUpdate(false);
    setWasDeletedRemotely(false);
  }, [remoteRecord, normalize, serialize]);

  const switchToCreateCopy = useCallback(() => {
    setIsNew(true);
    setWasDeletedRemotely(false);
    setHasRemoteUpdate(false);
  }, []);

  return {
    draft,
    setDraft,
    isNew,
    isDirty,
    hasRemoteUpdate,
    wasDeletedRemotely,
    openNew,
    openEdit,
    close,
    acceptRemoteUpdate,
    switchToCreateCopy,
  };
}
