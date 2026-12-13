import { useCallback, useEffect, useRef, useState } from 'react';
import { put } from './db';
import type { Session } from './types';

/**
 * Mantém uma cópia local da sessão para edição instantânea e grava cada alteração no
 * IndexedDB em ordem. Alterações vindas de fora (sincronização) só substituem a cópia
 * local quando são mais novas que a última gravação feita aqui.
 */
export function useSessionEditor(source: Session | null | undefined) {
  const [local, setLocal] = useState<Session | null>(source ?? null);
  const lastWrite = useRef(0);
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const localRef = useRef(local);
  localRef.current = local;

  useEffect(() => {
    const cur = localRef.current;
    if (!source) {
      if (cur && !cur.updatedAt) setLocal(null);
      else if (!cur) setLocal(null);
      return;
    }
    if (!cur || cur.id !== source.id || source.updatedAt > lastWrite.current) setLocal(source);
  }, [source]);

  const update = useCallback((next: Session) => {
    lastWrite.current = Math.max(Date.now(), lastWrite.current + 1);
    const stamped = { ...next, updatedAt: lastWrite.current };
    setLocal(stamped);
    chain.current = chain.current.then(() => put('sessions', stamped, { keepUpdatedAt: true })).catch((e) => console.error('Falha ao salvar sessão', e));
    return chain.current;
  }, []);

  return [local, update] as const;
}
