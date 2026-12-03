import {
  Baby,
  Briefcase,
  Car,
  Compass,
  Gift,
  GraduationCap,
  HeartPulse,
  Home,
  Laptop,
  PawPrint,
  Receipt,
  Shirt,
  ShoppingCart,
  Tag,
  TrendingUp,
  Utensils,
  Wallet,
  type LucideProps,
} from 'lucide-react';
import type { ComponentType } from 'react';

const ICON_MAP: Record<string, ComponentType<LucideProps>> = {
  ShoppingCart,
  Utensils,
  Home,
  Car,
  Laptop,
  Baby,
  GraduationCap,
  Compass,
  Shirt,
  HeartPulse,
  Gift,
  PawPrint,
  Receipt,
  Briefcase,
  Tag,
  TrendingUp,
  Wallet,
};

export const AVAILABLE_ICON_NAMES = Object.keys(ICON_MAP);

export function CategoryIcon({
  name,
  className = 'w-4 h-4',
}: {
  name: string;
  className?: string;
}) {
  const IconComponent = ICON_MAP[name] ?? Receipt;
  return <IconComponent className={className} />;
}
