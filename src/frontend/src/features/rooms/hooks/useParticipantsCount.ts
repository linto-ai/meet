import { useQuery } from '@tanstack/react-query'
import { keys } from '@/api/queryKeys'
import { fetchParticipantsCount } from '../api/fetchParticipantsCount'

const REFETCH_INTERVAL_MS = 10_000

/** Number of people already in the call, or null while unknown or on error. */
export const useParticipantsCount = (roomId: string) => {
  const { data } = useQuery({
    queryKey: [keys.participantsCount, roomId],
    queryFn: () => fetchParticipantsCount({ roomId }),
    refetchInterval: REFETCH_INTERVAL_MS,
    retry: false,
  })
  return data?.count ?? null
}
