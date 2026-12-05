import { useMutation, useQuery } from '@tanstack/react-query';
import { api } from './client';
import type { Channel } from './schemas';
import { useApp, type ActiveCase } from '../store/app';

export function useHealth() {
  const demo = useApp((s) => s.demoMode);
  return useQuery({
    queryKey: ['health', demo],
    queryFn: () => api.health(),
    refetchInterval: demo ? false : 10_000,
    retry: false,
  });
}

export function useRecords() {
  const demo = useApp((s) => s.demoMode);
  return useQuery({ queryKey: ['records', demo], queryFn: () => api.records(), staleTime: Infinity });
}

/** Caso de ejemplo del servidor (POST /demo). */
export function useDemoCase(enabled: boolean) {
  const demo = useApp((s) => s.demoMode);
  return useQuery({
    queryKey: ['demo-case', demo],
    queryFn: () => api.demo({ spectrum: true, include_trace: true }),
    staleTime: Infinity,
    enabled,
    retry: false,
  });
}

/** Análisis del caso activo (POST /analyze) con espectro y traza. */
export function useActiveAnalysis() {
  const active = useApp((s) => s.active);
  const demo = useApp((s) => s.demoMode);
  return useQuery({
    queryKey: ['analysis', demo, active?.record_id, active?.channel, active?.model],
    queryFn: () => api.analyze(toRequest(active!)),
    enabled: !!active,
    staleTime: Infinity,
    retry: false,
    placeholderData: (prev) => prev,
  });
}

export const toRequest = (a: ActiveCase) => ({
  model: a.model,
  record_id: a.record_id,
  channel: a.channel,
  include_trace: true,
  spectrum: true,
});

export function useDocumentAnalysis() {
  return useMutation({
    mutationFn: (v: { files: File[]; record_id: string; channel: Channel }) =>
      api.analyzeDocuments(v.files, { record_id: v.record_id, channel: v.channel, include_trace: true, spectrum: true }),
  });
}

export function useAIRecommendations() {
  return useMutation({ mutationFn: (v: Parameters<typeof api.aiRecommendations>[0]) => api.aiRecommendations(v) });
}

export function useServerDemo() {
  return useMutation({ mutationFn: (v: { record_id: string; channel: Channel }) => api.demo({ ...v, include_trace: true, spectrum: true }) });
}

export function useReview() {
  return useMutation({
    mutationFn: (v: { files: File[] | null; caso?: 'VIV-03' | 'VIV-02'; use_ai: boolean; record_id: string; channel: Channel }) =>
      v.files ? api.review(v.files, v) : api.reviewDemo({ caso: v.caso ?? 'VIV-03', use_ai: v.use_ai, record_id: v.record_id, channel: v.channel }),
  });
}
