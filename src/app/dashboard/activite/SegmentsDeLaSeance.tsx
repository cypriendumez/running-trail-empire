import { SessionSegments } from "@/components/activity/SessionSegments";
import { mesSegments, segmentsDeSeance } from "@/lib/segments/mesSegments";
import { createClient } from "@/lib/supabase/server";

/**
 * Les segments courus pendant une séance. À poser sous un `Suspense` : la première fois, le calcul
 * lit jusqu'à cent traces, et la séance n'a pas à l'attendre pour s'afficher.
 */
export async function SegmentsDeLaSeance({ userId, seance, jour }: { userId: string; seance: string; jour: string }) {
  return <SessionSegments efforts={segmentsDeSeance(await mesSegments(await createClient(), { userId, jour }), seance)} />;
}
