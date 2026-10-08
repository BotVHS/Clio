/**
 * Icones del Programa electoral per nom (catàleg de tipus i operacions d'IA).
 * Mapa explícit en lloc de `import * as Icons from "lucide-react"`: la importació
 * completa impedeix el tree-shaking i dispara la memòria del build.
 */

import {
  BarChart3, CheckSquare, Circle, FileCheck, FileText, Gauge, Inbox, Lightbulb, Link2, ListChecks, Megaphone,
  MessageSquareQuote, MessagesSquare, Newspaper, PenLine, Search, SearchCheck, ShieldAlert, ShieldCheck, Sparkles,
  Stethoscope, StickyNote, Swords, Target, Users, Wand2,
  type LucideIcon,
} from "lucide-react";

const ICONES: Record<string, LucideIcon> = {
  BarChart3, CheckSquare, FileCheck, FileText, Gauge, Inbox, Lightbulb, Link2, ListChecks, Megaphone,
  MessageSquareQuote, MessagesSquare, Newspaper, PenLine, Search, SearchCheck, ShieldAlert, ShieldCheck, Sparkles,
  Stethoscope, StickyNote, Swords, Target, Users, Wand2,
};

export function iconaPerNom(nom: string, perDefecte: LucideIcon = Circle): LucideIcon {
  return ICONES[nom] ?? perDefecte;
}
