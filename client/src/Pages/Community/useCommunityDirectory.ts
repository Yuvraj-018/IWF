import { useEffect, useState } from "react";
import { getCommunityDirectory, type CommunityDirectory, type CommunityPerson } from "@/services/communityService";

/** Shared by the tabs, so switching between them does not load the list again. */
let latest: { at: number; request: Promise<CommunityDirectory> } | null = null;
const FRESH_MS = 60_000;

function load(): Promise<CommunityDirectory> {
  if (!latest || Date.now() - latest.at > FRESH_MS) {
    const request = getCommunityDirectory();
    latest = { at: Date.now(), request };
    request.catch(() => {
      latest = null;
    });
  }
  return latest.request;
}

export function useCommunityDirectory() {
  const [directory, setDirectory] = useState<CommunityDirectory | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    load()
      .then((d) => alive && setDirectory(d))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, []);
  return {
    people: directory?.people ?? NOBODY,
    counts: directory?.counts ?? null,
    loading: !directory && !failed,
    failed,
  };
}

const NOBODY: CommunityPerson[] = [];
