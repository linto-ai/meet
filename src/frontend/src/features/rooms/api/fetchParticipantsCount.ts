import { fetchApi } from '@/api/fetchApi'

/** `count` is null when the backend cannot tell (e.g. LiveKit unreachable). */
export type ApiParticipantsCount = { count: number | null }

export const fetchParticipantsCount = ({ roomId }: { roomId: string }) => {
  return fetchApi<ApiParticipantsCount>(`/rooms/${roomId}/participants-count/`)
}
