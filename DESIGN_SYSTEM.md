# Clio Design System

## Overview

Clio es una aplicació web moderne, basada en **Next.js 14.2** amb **Tailwind CSS** i **React 18**. El disseny segueix una filosofia minimalista, limpia i professional, optimitzada per a ser usada per assessors polítics de l'Aliança Catalana.

---

## 1. Paleta de Colors

### Colors Primaris (Brand)

| Color | Valor HEX | RGB | Ús |
|-------|-----------|-----|-----|
| **Brand Primary** | `#0f4c81` | rgb(15, 76, 129) | Bottons principals, navegació activa, accents |
| **Brand Hover** | `#0a3a63` | rgb(10, 58, 99) | Hover state dels bottons primary |
| **Brand Light** | `#e8f0f9` | rgb(232, 240, 249) | Fons per a botons dashed, backgrounds suaus |
| **Brand Secondary (Red)** | `#B0001A` | rgb(176, 0, 26) | Alerts, errors, CTAs secundàries (ús limitat) |
| **Brand Secondary Hover** | `#C8001E` | rgb(200, 0, 30) | Hover state del brand secondary |
| **Brand Light Red** | `#FDEDEF` | rgb(253, 222, 239) | Fons per a alerts suaus |

### Colors Neutros

| Color | Valor HEX | RGB | Ús |
|-------|-----------|-----|-----|
| **Background** | `#F5F7FA` | rgb(245, 247, 250) | Fons general de la pàgina |
| **Surface** | `#FFFFFF` | rgb(255, 255, 255) | Fons de cards, inputs, components |
| **Border** | `#E8EDF3` | rgb(232, 237, 243) | Borders normals, dividers |

### Text Colors

| Color | Valor HEX | RGB | Ús |
|-------|-----------|-----|-----|
| **Text Primary** | `#0D1B2A` | rgb(13, 27, 42) | Text principal, headers |
| **Text Secondary** | `#6B7A8D` | rgb(107, 122, 141) | Text secundari, descripcions |
| **Text Tertiary** | `#9AAABB` | rgb(154, 170, 187) | Text dèbil, labels, placeholders |

### Colors Adicionals (Semantic)

| Color | HEX | Ús |
|-------|-----|-----|
| **Success** | `#10b981` | Confirmacions, estados correctes |
| **Warning** | `#f59e0b` | Avisos, atenció |
| **Error** | `#ef4444` | Errors, inputs inválids |
| **Info** | `#3b82f6` | Informació, notes |

### Scrollbar Colors

- **Track**: Transparent
- **Thumb**: `#D1D9E2`
- **Thumb Hover**: `#9AAABB`

---

## 2. Tipografia

### Font Family

- **Primary Font**: `Geist` (variable font)
- **Fallback**: `system-ui, sans-serif`

### Font Scales & Styles

#### Page Title
- **Size**: 28px
- **Weight**: 700 (Bold)
- **Letter Spacing**: -0.5px
- **Line Height**: 1.2
- **CSS Class**: `.text-page-title`

#### Section Label
- **Size**: 11px
- **Weight**: 600 (Semi-bold)
- **Letter Spacing**: 1px (uppercase)
- **Line Height**: 1.4
- **CSS Class**: `.text-section-label`
- **Sempre**: UPPERCASE

#### Body Text (Default)
- **Size**: 13-15px
- **Weight**: 400 (Regular)
- **Line Height**: 1.5

#### Small Text
- **Size**: 12px
- **Weight**: 400
- **Line Height**: 1.4

#### Tiny Text
- **Size**: 9-10px
- **Weight**: 400-600
- **Line Height**: 1.4

---

## 3. Espaiat (Spacing System)

Clio utilitza un **spacing system precís pixel-perfect** on cada valor 1:1 mapa a píxels:

```
1px, 2px, 3px, 4px, 5px, 6px, 7px, 8px, 9px, 10px,
11px, 12px, 14px, 16px, 18px, 20px, 22px, 24px, 28px, 32px,
36px, 40px, 44px, 48px, 52px, 56px, 60px, 64px, 72px, 80px, 96px
```

### Espaiat Comú

| Ús | Valor | Píxels |
|-----|-------|--------|
| Micro spacing (elements dins bottons) | 6 | 6px |
| Xicotspacing (gap entre items lleugers) | 8 | 8px |
| Small gap | 10-12 | 10-12px |
| Normal gap (default) | 16 | 16px |
| Medium gap | 20 | 20px |
| Large gap | 24 | 24px |
| Extra large gap | 32-48 | 32-48px |

---

## 4. Border Radius

| Nom | Valor | Ús |
|-----|-------|-----|
| **small** | 8px | Inputs, bottons, petits components |
| **card** | 12px | Cards, modals principals, containers |
| **pill** | 20px | Badges, bottons rounded, elements pills |

---

## 5. Shadows (Box Shadows)

Clio utilitza shadows suaus per a crear profunditat sense ser agresiu.

### Shadow Definitions

#### `shadow-card` (Base)
```css
0 1px 3px 0 rgba(13,27,42,0.07),
0 1px 2px -1px rgba(13,27,42,0.04)
```
- Ús: Cards normals, bottons, components base
- Efecte: Subtil, calmand

#### `shadow-card-hover`
```css
0 4px 14px 0 rgba(13,27,42,0.10),
0 2px 4px -1px rgba(13,27,42,0.05)
```
- Ús: Cards en hover, elevació
- Efecte: Més profund, interactiu

#### `shadow-card-md` (Medium)
```css
0 2px 8px 0 rgba(13,27,42,0.08),
0 1px 3px -1px rgba(13,27,42,0.04)
```
- Ús: Modals, dropdowns, panels flotants
- Efecte: Intermedi entre base i hover

---

## 6. Components

### 6.1 Button

**Variants**: primary | secondary | ghost | dashed | danger

#### Primary Button
```
Background: #0f4c81
Color: White
Hover: background #0a3a63, shadow-card-hover
Active: scale(0.97)
Disabled: opacity 50%
```

#### Secondary Button
```
Background: #FFFFFF
Border: 1px solid #E8EDF3
Color: #0D1B2A
Hover: 
  - background #F5F7FA
  - border #9AAABB
  - shadow-card
Active: scale(0.97)
```

#### Ghost Button
```
Background: transparent
Color: #6B7A8D
Hover:
  - color #0D1B2A
  - background #F5F7FA
Active: scale(0.97)
```

#### Dashed Button
```
Border: 1px dashed #E8EDF3
Color: #6B7A8D
Hover:
  - border-color #0f4c81
  - color #0f4c81
  - background #e8f0f9
Active: scale(0.97)
```

#### Danger Button
```
Background: #fef2f2
Border: 1px solid #fecaca
Color: #dc2626
Hover:
  - background #fee2e2
  - border #fca5a5
```

**Sizes**: sm | md | lg
- **sm**: px-10 py-5, text-12px, gap-6
- **md**: px-14 py-8, text-13px, gap-8
- **lg**: px-20 py-11, text-14px, gap-8

**Loading State**:
- Spinner inline de 14x14px en border-2
- Color del text actual (white per primary, etc)
- Animació: spin indefinida

---

### 6.2 Card

**Base Styles**:
```
Background: #FFFFFF
Border: 1px solid #E8EDF3
Border-radius: 12px
Padding: 16px (inner spacing)
Shadow: shadow-card
```

**Hover Variant**:
```
Cursor: pointer
Transition: all 150ms
Hover:
  - border-color #9AAABB
  - shadow: shadow-card-hover
Active:
  - background #F5F7FA
```

---

### 6.3 Input

**Base Styles**:
```
Width: 100%
Padding: 12px horizontal, 8px vertical
Background: #FFFFFF
Border: 1px solid #E8EDF3
Border-radius: 8px
Font-size: 15px
Color: #0D1B2A
Outline: none
Transition: border-color 100ms
```

**Label** (optional):
```
Font-size: 11px (section-label)
Font-weight: 600
Letter-spacing: 1px
Color: #9AAABB
Text-transform: uppercase
Margin-bottom: 4px
```

**Placeholder**:
```
Color: #9AAABB
```

**Focus State**:
```
Border-color: #0D1B2A
Outline: none (handled by :focus-visible global)
```

**Error State**:
```
Border-color: #ef4444
Error message (below input):
  - Font-size: 12px
  - Color: #ef4444
  - Margin-top: 4px
```

---

### 6.4 Badge

**Base Styles**:
```
Display: inline-flex
Border-radius: 20px (pill)
Font-weight: 600
Letter-spacing: wide (0.06em)
```

**Sizes**: sm | md
- **sm**: px-8 py-2, text-10px
- **md**: px-8 py-4, text-11px

**Color Behavior**:
```
If color provided:
  - Background: color + 15% opacity (color15)
  - Text: color full
  
If no color:
  - Background: #F0F0F0
  - Text: #888888
```

---

### 6.5 SideNav (Navigation Lateral)

**Layout**: Desktop only (hidden en mobile)
```
Position: fixed left-0 top-0
Width: 220px
Height: 100vh
Background: #0f4c81 (brand color)
Z-index: 50
Flex column
```

**Logo Section**:
```
Padding: 24px top, 20px bottom horizontal
Border-bottom: 1px solid rgba(255,255,255,0.1)

Organization name (text-9px, uppercase, tracking-2px):
  Color: rgba(255,255,255,0.4)
  Font-weight: 700
  Margin-bottom: 8px

Logo (text-22px, bold):
  Color: white
  Font-weight: 700
  Tracking-tight
  
Username (text-11px, optional):
  Color: rgba(255,255,255,0.45)
  Margin-top: 10px
  Truncate
```

**Navigation Items**:
```
Padding: 16px vertical, 10px horizontal (container)
Space-y: 2px (gap entre items)

Section Label (text-9px, uppercase):
  Color: rgba(255,255,255,0.25)
  Font-weight: 700
  Tracking: 1.5px
  Padding: 12px horizontal
  Margin-bottom: 8px

Link Inactive:
  Padding: 10px vertical, 12px horizontal
  Color: rgba(255,255,255,0.6)
  Background: transparent
  Hover: 
    - color: white
    - background: rgba(255,255,255,0.1)
  Active (pressed): background rgba(255,255,255,0.15)

Link Active:
  Padding: 10px vertical, 12px horizontal
  Color: white
  Background: rgba(255,255,255,0.15)
  Border-left: 3px solid white (left side indicator)
  Font-weight: 500

Border-radius: 12px (card radius)
Icon: 15px size, stroke-width 2.2px (active) o 1.8px (inactive)
Font-size: 13px
Transition: all 150ms
```

**Logout Button** (bottom section):
```
Padding: 16px vertical, 10px horizontal (container)
Border-top: 1px solid rgba(255,255,255,0.1)

Button styling:
  Full width
  Padding: 10px vertical, 12px horizontal
  Border-radius: 12px
  Font-size: 13px
  Font-weight: 500
  Color: rgba(255,255,255,0.45)
  Hover:
    - color: white
    - background: rgba(255,255,255,0.1)
  Active: background rgba(255,255,255,0.15)
```

---

### 6.6 DesktopHeader (Top Header)

**Layout**: Desktop only
```
Position: fixed top-0 left-[220px] right-0
Height: 52px
Z-index: 40
Background: #FFFFFF
Border-bottom: 1px solid #E8EDF3
Shadow: shadow-card
Display: flex
Justify-content: space-between
Align-items: center
Padding: 32px horizontal
```

**Left Section (Page Label)**:
```
Font-size: 13px
Font-weight: 600
Color: #0D1B2A
```

**Right Section**:
```
Display: flex
Gap: 20px
Align-items: center

Date (hidden en devices < xl):
  Font-size: 12px
  Color: #9AAABB
  Text-transform: capitalize

Alert Bell:
  Icon: Lucide Bell, 17px
  Color: #9AAABB (o #0f4c81 si hi ha alerts)
  
  Badge (quan alertCount > 0):
    Position: absolute -top-1 -right-1
    Size: 14x14px
    Border-radius: 50%
    Background: #0f4c81
    Color: white
    Font-size: 9px
    Font-weight: 700
    Display: flex justify-center items-center

User Avatar:
  Size: 32x32px
  Border-radius: 50%
  Background: #0f4c81
  Color: white
  Font-size: 12px
  Font-weight: 700
  Shadow: shadow-card
  
  Initials: 2 primeres lletres del name uppercase

User Info (hidden en devices < xl):
  Name:
    Font-size: 12px
    Font-weight: 500
    Color: #0D1B2A
  Role:
    Font-size: 10px
    Color: #9AAABB
    Text-transform: capitalize
    Margin-top: 4px
```

---

### 6.7 TopBar (Mobile Header)

**Layout**: Mobile only (lg:hidden)
```
Position: fixed top-0 left-0 right-0
Height: 48px
Z-index: 40
Background: #0f4c81
Display: flex
Justify-content: space-between
Align-items: center
Padding: 16px horizontal
```

**Left Section (Logo)**:
```
Flex column
Leading: none

Organization (text-9px):
  Font-weight: 700
  Tracking: 1.5px uppercase
  Color: rgba(255,255,255,0.6)

Logo (text-15px):
  Font-weight: 700
  Tracking: tight
  Color: white
```

**Right Section**:
```
Display: flex
Gap: 10px
Align-items: center

Username (if available):
  Font-size: 12px
  Color: rgba(255,255,255,0.6)
  First name only

Logout Button:
  Padding: 6px
  Color: rgba(255,255,255,0.6)
  Icon: 18px
  Hover: color white
  Transition: color
```

---

## 7. Animations & Transitions

### Global Focus Ring
```css
:focus-visible {
  outline: 2px solid #0f4c81;
  outline-offset: 2px;
  border-radius: 6px;
}
```

### Button Active Scale
```css
active:scale(0.97)
transition-all duration-150
```

### Smooth Scroll
```css
html {
  scroll-behavior: smooth;
}
```

### Toast Animation (slide-up)
```css
@keyframes slide-up {
  from {
    transform: translateY(12px);
    opacity: 0;
  }
  to {
    transform: translateY(0);
    opacity: 1;
  }
}
.animate-slide-up {
  animation: slide-up 0.2s ease-out both;
}
```

### Preview Panel Slide-in (right)
```css
@keyframes slide-in-right {
  from {
    transform: translateX(100%);
    opacity: 0.6;
  }
  to {
    transform: translateX(0);
    opacity: 1;
  }
}
.animate-slide-in-right {
  animation: slide-in-right 0.22s cubic-bezier(0.22, 1, 0.36, 1) both;
}
```

### Standard Transitions
- **Color/Border**: 100ms
- **All (size, position)**: 150ms
- **Duration**: `transition-all duration-150`

---

## 8. Responsive Design

### Breakpoints (Tailwind Standard)

| Breakpoint | Width | Ús |
|-----------|-------|-----|
| Mobile | < 768px | sm (default) |
| Tablet | ≥ 768px | md |
| Desktop | ≥ 1024px | lg |
| Large Desktop | ≥ 1280px | xl |

### Mobile-First Strategy
- **SideNav**: hidden per defecte, `lg:flex` en desktop
- **TopBar**: visible per defecte, `lg:hidden` en desktop
- **DesktopHeader**: hidden per defecte, `lg:flex` en desktop
- **Font sizes**: més petites en mobile, escalades en desktop

---

## 9. Text Rendering & Font Smoothing

```css
body {
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  text-rendering: optimizeLegibility;
}
```

---

## 10. Selection & Scrollbar

### Text Selection
```css
::selection {
  background: #d0e4f7;
  color: #0f4c81;
}
```

### Scrollbar (webkit)
```css
::-webkit-scrollbar {
  width: 5px;
  height: 5px;
}
::-webkit-scrollbar-track {
  background: transparent;
}
::-webkit-scrollbar-thumb {
  background: #D1D9E2;
  border-radius: 10px;
}
::-webkit-scrollbar-thumb:hover {
  background: #9AAABB;
}
```

---

## 11. Patrons Comuns de Disseny

### Card Layout
1. **Fons blanc** amb border gris suau
2. **Padding consistent** (16px)
3. **Shadow suau** per a depth
4. **Hover effect** (border + shadow més fort)

### List Items
1. Flexbox horizontal
2. Gap consistent (16px)
3. Icons de 16-18px (lucide-react)
4. Hover state amb background suau

### Modal/Panel
1. **Overlay**: semi-transparent dark
2. **Content**: card amb `shadow-card-md`
3. **Close button**: ghost variant
4. **Actions**: bottons en bottom

### Form Layout
1. Labels uppercase, xicot, secundari
2. Inputs amb border, not shadow
3. Error messages en vermell
4. Helper text en gray tertiary

---

## 12. Icon Library

**Clio usa**: Lucide React (`lucide-react`)

### Icon Sizes Comuns
- **Small**: 15px (navigation, inline)
- **Medium**: 17px (headers)
- **Large**: 18-20px (prominent actions)

### Icon Colors
- Inherit from text color (usually)
- Brand color per a important actions
- Gray tertiary per a disabled/secondary

### Stroke Width
- **Active/Prominent**: 2.2px
- **Inactive/Secondary**: 1.8px
- **Default**: 2px

---

## 13. Casos d'Ús Específics de Clio

### Intervencions (Documents)
- Cards amb preview
- Rich text editor (TipTap)
- Document chat interface

### Arxius (Drive)
- File browser grid view
- Icons per a tipus de fitxers
- Upload zone (dashed border)
- Preview panel (slide-in right)

### Xarxes Socials
- Timeline view
- Posts with metadata
- Actions (like, share, etc)

---

## 14. Accessibility

### Focus Management
- `:focus-visible` outline en brand color
- Clear visual indicators per a active states
- Sufficient color contrast (WCAG AA min)

### Keyboard Navigation
- All interactive elements keyboard accessible
- Tab order logical
- Visible focus indicators

### Semantic HTML
- Proper heading hierarchy
- ARIA labels per a icons
- Form labels associated

---

## 15. Design Tokens Summary

```javascript
{
  colors: {
    brand: "#0f4c81",
    brandHover: "#0a3a63",
    brandLight: "#e8f0f9",
    brandRed: "#B0001A",
    background: "#F5F7FA",
    surface: "#FFFFFF",
    border: "#E8EDF3",
    textPrimary: "#0D1B2A",
    textSecondary: "#6B7A8D",
    textTertiary: "#9AAABB",
  },
  typography: {
    fontFamily: "Geist, system-ui, sans-serif",
    sizes: {
      pageTitle: "28px",
      sectionLabel: "11px",
      body: "13-15px",
      small: "12px",
      tiny: "9-10px",
    },
  },
  spacing: "1:1 píxels (1px-96px scale)",
  borderRadius: {
    small: "8px",
    card: "12px",
    pill: "20px",
  },
  shadows: {
    card: "0 1px 3px rgba(13,27,42,0.07), 0 1px 2px -1px rgba(13,27,42,0.04)",
    cardHover: "0 4px 14px rgba(13,27,42,0.10), 0 2px 4px -1px rgba(13,27,42,0.05)",
    cardMd: "0 2px 8px rgba(13,27,42,0.08), 0 1px 3px -1px rgba(13,27,42,0.04)",
  },
  transitions: {
    standard: "150ms",
    color: "100ms",
  },
}
```

---

## 16. Implementació Técnica

### Framework & Tools
- **Framework**: Next.js 14.2
- **Styling**: Tailwind CSS 3.4
- **UI Icons**: Lucide React
- **Font**: Geist (Next.js default)
- **Components**: React 18
- **State**: Zustand
- **API Calls**: React Query

### CSS Architecture
- Utility-first (Tailwind)
- Global styles en `globals.css`
- Theme configuration en `tailwind.config.ts`
- No custom CSS files per component (all Tailwind)

### Color Variables (CSS Custom Properties)
```css
:root {
  --background: #F5F7FA;
  --surface: #FFFFFF;
  --border: #E8EDF3;
  --text-primary: #0D1B2A;
  --text-secondary: #6B7A8D;
  --text-tertiary: #9AAABB;
  --brand: #B0001A; /* Note: uses red variant in globals */
  --brand-hover: #C8001E;
  --brand-light: #FDEDEF;
}
```

---

## Notes Importants per a IAs de Disseny

1. **Paleta Limited**: Solo 3 colors primaris (blue, gray, red). No usar altres colors.
2. **Spacing Precís**: Sempre usar valors de la scale de spacing (no random pixels).
3. **Shadows Suaus**: Les shadows són subtils, no agresives. Usar solo per a elevation.
4. **Typography Clean**: Solo Geist font, sans-serif, pesos limitados (400, 600, 700).
5. **Transitions Subtils**: 150ms per a tot, smooth i professional.
6. **Responsive First**: Mobile-first approach, desktop enhancements amb lg: prefix.
7. **No Custom CSS**: Tot es fa amb Tailwind utilities, no custom CSS.
8. **Accessibility**: Always include focus states i color contrast adequat.
9. **Icons**: Lucide React, 15-20px sizes, stroke-width 1.8-2.2px.
10. **Components Consistent**: Seguir patterns establits, no inventar noves variants.

---

Generated: 2026-04-18
Version: 1.0
Language: Catalan + English (bilingual for clarity)
