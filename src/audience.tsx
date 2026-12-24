import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useCircle } from './circle'
import type { Visibility } from './contents'
import { Chips } from './parts'

type Choice = 'friends' | 'direct' | 'private' | `group:${string}`
export interface Audience {
  visibility: Visibility
  in_group: string | null
  recipients: string[] | null
}

export const flip = (list: string[], value: string) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value])

export function FriendChips({ to, setTo, also = [] }: { to: string[]; setTo: (to: string[]) => void; also?: string[] }) {
  const { friends, name } = useCircle()
  // Chi aveva già ricevuto il contenuto resta tra le scelte, anche se non è più un amico.
  const past = also.filter((id) => !friends.some((p) => p.id === id))
  const options = [...friends.map((p): [string, string] => [p.id, p.name]), ...past.map((id): [string, string] => [id, name(id)])]
  if (options.length === 0) {
    return (
      <p>
        Serve almeno un amico.{' '}
        <Link className="link-inline" to="/amici">
          Trova amici
        </Link>
      </p>
    )
  }
  return <Chips label="A chi" options={options} chosen={(v) => to.includes(v)} toggle={(v) => setTo(flip(to, v))} />
}

/** Chi può vedere un contenuto. `allow` toglie le scelte che non hanno senso per quel tipo. */
export function useAudience(
  start: { visibility: Visibility; group_id?: string | null; to?: string[] },
  allow: { direct?: boolean; private?: boolean } = { direct: true, private: true },
): { value: Audience; ready: boolean; picker: ReactNode } {
  const { friends, groups } = useCircle()
  const [choice, setChoice] = useState<Choice>(start.visibility === 'group' ? `group:${start.group_id}` : start.visibility)
  const [to, setTo] = useState<string[]>(start.to ?? [])
  const group = choice.startsWith('group:') ? choice.slice(6) : null
  const options: [Choice, string][] = [
    ...(allow.private ? [['private', 'Solo io'] as [Choice, string]] : []),
    ['friends', 'Tutti gli amici'],
    ...groups.map((g): [Choice, string] => [`group:${g.id}`, g.name]),
    ...(group && !groups.some((g) => g.id === group) ? [[choice, 'Un gruppo di cui non fai più parte'] as [Choice, string]] : []),
    ...(allow.direct ? [['direct', 'Scegli chi'] as [Choice, string]] : []),
  ]
  return {
    value: {
      visibility: group ? 'group' : (choice as Visibility),
      in_group: group,
      recipients: choice === 'direct' ? to : null,
    },
    ready: choice !== 'direct' || to.length > 0,
    picker: (
      <>
        <Chips label="Chi può vederla" options={options} chosen={(v) => v === choice} toggle={setChoice} />
        {choice === 'direct' && <FriendChips to={to} setTo={setTo} also={start.to} />}
        {choice === 'friends' && friends.length === 0 && <p className="small">Non hai ancora amici: per ora la vedi solo tu.</p>}
      </>
    ),
  }
}
