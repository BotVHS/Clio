import {
  BookOpen, Briefcase, Building2, Flag, Gavel, Globe, GraduationCap, Handshake, HeartPulse, Home,
  Landmark, Laptop, Leaf, MapPin, Megaphone, Network, Newspaper, Palette, Scale, Shield, Sparkles,
  Shapes, Tractor, Train, Users, Wallet, type LucideIcon,
} from "lucide-react";

/** Icones seleccionables per a secretaries i òrgans. */
export const ORG_ICONS: Record<string, LucideIcon> = {
  Network, Megaphone, Wallet, Scale, GraduationCap, HeartPulse, Building2, Globe, Shield, Briefcase,
  Leaf, Users, Newspaper, Laptop, Tractor, Landmark, Flag, Handshake, MapPin, BookOpen, Home, Train,
  Palette, Gavel, Sparkles, Shapes,
};

export function orgIcon(name: string | undefined, fallback: LucideIcon = Briefcase): LucideIcon {
  return (name && ORG_ICONS[name]) || fallback;
}
