import {
  LayoutDashboard,
  Clock,
  HardHat,
  MessageCircle,
  BookOpen,
  Calculator,
  Receipt,
  Package,
  Users,
  Settings,
  FileText,
  Bot,
  ShieldAlert,
  Box
} from 'lucide-react';

export const NAV_ITEMS = [
  // 1. Řízení a analýza
  { id: 'reporty', icon: LayoutDashboard, label: 'Přehled & Analýza', roles: ['SUPERADMIN', 'REDITEL', 'ADMINISTRACE', 'VEDOUCI', 'MONTER'] },
  { id: 'projekty', icon: HardHat, label: 'Projekty & Zakázky', roles: ['SUPERADMIN', 'REDITEL', 'ADMINISTRACE', 'VEDOUCI', 'MONTER'] },
  { id: 'ifc-bim', icon: Box, label: '3D BIM & Výkresy', roles: ['SUPERADMIN', 'REDITEL', 'ADMINISTRACE', 'VEDOUCI', 'MONTER'] },

  // 2. Technické výpočty
  { id: 'kalkulacka', icon: Calculator, label: 'Kalkulačka & Rozpočty', roles: ['SUPERADMIN', 'REDITEL', 'ADMINISTRACE', 'VEDOUCI', 'MONTER'] },

  // 3. Stavba a terén
  { id: 'dochazka', icon: Clock, label: 'Docházka (GPS)', roles: ['SUPERADMIN', 'REDITEL', 'ADMINISTRACE', 'VEDOUCI', 'MONTER'] },
  { id: 'denik', icon: BookOpen, label: 'Stavební deník', roles: ['SUPERADMIN', 'REDITEL', 'VEDOUCI', 'MONTER'] },
  { id: 'kolize', icon: ShieldAlert, label: 'Kolize stavby', roles: ['SUPERADMIN', 'REDITEL', 'ADMINISTRACE', 'VEDOUCI', 'MONTER'] },

  // 4. Ekonomika a sklad
  { id: 'faktury', icon: Receipt, label: 'Faktury & GPS ověření', roles: ['SUPERADMIN', 'REDITEL', 'ADMINISTRACE', 'VEDOUCI', 'MONTER'] },
  { id: 'sklad', icon: Package, label: 'Sklad & Distribuce', roles: ['SUPERADMIN', 'REDITEL', 'ADMINISTRACE', 'VEDOUCI'] },

  // 5. Asistence a správa
  { id: 'asistent', icon: Bot, label: 'AI Asistent & Troubleshooting', roles: ['SUPERADMIN', 'REDITEL', 'ADMINISTRACE', 'VEDOUCI', 'MONTER'] },
  { id: 'documents', icon: FileText, label: 'Dokumenty & Podpisy', roles: ['SUPERADMIN', 'REDITEL', 'ADMINISTRACE', 'VEDOUCI'] },
  { id: 'team', icon: Users, label: 'Team & Uživatelé', roles: ['SUPERADMIN', 'REDITEL', 'ADMINISTRACE', 'VEDOUCI'] },
  { id: 'nastaveni', icon: Settings, label: 'Nastavení', roles: ['SUPERADMIN', 'REDITEL', 'ADMINISTRACE', 'VEDOUCI', 'MONTER'] }
];
