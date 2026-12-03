import {useCallback, useEffect, useState} from 'react';
import type {CompanionApi, PackContext, SaveProfile, SaveProfileList} from '../platform/api';
import {getActivePackContext, setActivePackContext} from '../platform/pack-store';

export type PackContextState = {
  phase: 'loading' | 'ready' | 'error';
  context: PackContext;
  profilesPhase: 'loading' | 'ready' | 'unavailable' | 'error';
  profiles: SaveProfile[];
  activeProfileId: string | null;
  selectingProfileId: string | null;
  selectionError: boolean;
  reloadProfiles(): Promise<void>;
  selectProfile(profile: SaveProfile): Promise<boolean>;
};

export function usePackContext(api: () => CompanionApi, sourceRevision: number): PackContextState {
  const [phase, setPhase] = useState<'loading' | 'ready' | 'error'>('loading');
  const [context, setContext] = useState<PackContext>(() => getActivePackContext());
  const [profilesPhase, setProfilesPhase] = useState<'loading' | 'ready' | 'unavailable' | 'error'>('loading');
  const [profiles, setProfiles] = useState<SaveProfile[]>([]);
  const [activeProfileId, setActiveProfileId] = useState<string | null>(null);
  const [selectingProfileId, setSelectingProfileId] = useState<string | null>(null);
  const [selectionError, setSelectionError] = useState(false);

  const loadProfiles = useCallback(async () => {
    const bridge = api() as Partial<CompanionApi>;
    if (!bridge.listSaveProfiles) {
      setProfilesPhase('unavailable');
      setProfiles([]);
      setActiveProfileId(null);
      return;
    }
    setProfilesPhase('loading');
    try {
      const listed: SaveProfileList = await bridge.listSaveProfiles();
      setProfiles(listed.profiles);
      setActiveProfileId(listed.activeProfileId);
      setProfilesPhase('ready');
    } catch {
      setProfilesPhase('error');
    }
  }, [api]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: sourceRevision força recarga do contexto e perfis ao alternar fonte ou perfil
  useEffect(() => {
    let active = true;
    const bridge = api() as Partial<CompanionApi>;
    if (bridge.readPackContext) {
      setPhase((current) => (current === 'ready' ? current : 'loading'));
      void Promise.resolve(bridge.readPackContext()).then(
        (loaded) => {
          if (!active) return;
          setActivePackContext(loaded);
          setContext(loaded);
          setPhase('ready');
        },
        () => {
          if (active) setPhase('error');
        },
      );
    } else {
      setPhase('ready');
    }

    if (bridge.listSaveProfiles) {
      setProfilesPhase((current) => (current === 'ready' ? current : 'loading'));
      void Promise.resolve(bridge.listSaveProfiles()).then(
        (listed) => {
          if (!active) return;
          setProfiles(listed.profiles);
          setActiveProfileId(listed.activeProfileId);
          setProfilesPhase('ready');
        },
        () => {
          if (active) setProfilesPhase('error');
        },
      );
    } else {
      setProfilesPhase('unavailable');
    }

    return () => {
      active = false;
    };
  }, [api, sourceRevision]);

  const selectProfile = useCallback(
    async (profile: SaveProfile): Promise<boolean> => {
      const bridge = api() as Partial<CompanionApi>;
      if (!bridge.selectSaveProfile) return false;
      setSelectingProfileId(profile.id);
      setSelectionError(false);
      try {
        await bridge.selectSaveProfile(profile.id);
        if (bridge.readPackContext) {
          const loaded = await bridge.readPackContext();
          setActivePackContext(loaded);
          setContext(loaded);
          setPhase('ready');
        }
        if (bridge.listSaveProfiles) {
          const listed = await bridge.listSaveProfiles();
          setProfiles(listed.profiles);
          setActiveProfileId(listed.activeProfileId);
          setProfilesPhase('ready');
        }
        return true;
      } catch {
        setSelectionError(true);
        return false;
      } finally {
        setSelectingProfileId(null);
      }
    },
    [api],
  );

  return {
    phase,
    context,
    profilesPhase,
    profiles,
    activeProfileId,
    selectingProfileId,
    selectionError,
    reloadProfiles: loadProfiles,
    selectProfile,
  };
}
