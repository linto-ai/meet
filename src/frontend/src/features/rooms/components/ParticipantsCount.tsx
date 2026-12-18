import { useTranslation } from 'react-i18next'
import { Text } from '@/primitives'
import { useParticipantsCount } from '../hooks/useParticipantsCount'

/**
 * Tells how many people are already in the call. Mounted only while the
 * pre-join form is shown, so polling stops once the user leaves it.
 * While the count is unknown (loading, error) it shows a non-breaking space
 * in the same element: the line keeps its height, so the vertically centred
 * form does not jump when the count arrives. The element is a polite live
 * region (role="status") that is empty-looking at first, so a screen reader
 * says nothing until the count appears, then announces it.
 */
export const ParticipantsCount = ({ roomId }: { roomId: string }) => {
  const { t } = useTranslation('rooms', { keyPrefix: 'join.participantsCount' })
  const count = useParticipantsCount(roomId)

  return (
    <Text
      variant="note"
      role="status"
      aria-live="polite"
      margin={false}
      centered
    >
      {count === null
        ? ' '
        : count === 0
          ? t('empty')
          : t('present', { count })}
    </Text>
  )
}
