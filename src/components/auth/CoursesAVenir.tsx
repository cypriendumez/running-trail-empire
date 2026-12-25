"use client";

import { createContext, useContext, type ReactNode } from "react";

/** Le nombre de courses à venir, lu côté serveur par `app/(auth)/layout.tsx`. `null` : non lu, on ne l'affiche pas. */
const Contexte = createContext<number | null>(null);

export function CoursesAVenirProvider({ nombre, children }: { nombre: number | null; children: ReactNode }) {
  return <Contexte.Provider value={nombre}>{children}</Contexte.Provider>;
}

export const useCoursesAVenir = () => useContext(Contexte);
