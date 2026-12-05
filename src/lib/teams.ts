import { useEffect, useState } from 'react'
import { supabase, type Team } from './supabase'

let cache: Team[] | null = null
let pending: Promise<Team[]> | null = null
const listeners = new Set<(t: Team[]) => void>()

export function loadTeams(force = false): Promise<Team[]> {
  if (cache && !force) return Promise.resolve(cache)
  if (pending && !force) return pending
  pending = (async () => {
    const { data } = await supabase.from('rnb_teams').select('*').order('position')
    cache = (data as Team[]) ?? []
    pending = null
    listeners.forEach((l) => l(cache!))
    return cache
  })()
  return pending
}

export function useTeams() {
  const [teams, setTeams] = useState<Team[]>(cache ?? [])
  useEffect(() => {
    listeners.add(setTeams)
    loadTeams().then(setTeams)
    return () => {
      listeners.delete(setTeams)
    }
  }, [])
  return teams
}

export const NO_TEAM_COLOR = '#B8ACA2'
