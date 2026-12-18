import {
  Activity,
  BarChart3,
  ChartColumn,
  Download,
  FileText,
  LayoutDashboard,
  Library,
  LogOut,
  Menu,
  NotebookPen,
  Settings,
  UserRound,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { useI18n, type TranslationKey } from '../../i18n'
import { cn, initials } from '../../lib/utils'
import type { UserRole } from '../../lib/types'
import { LanguageToggle } from '../ui/LanguageToggle'
import { ThemeToggle } from '../ui/ThemeToggle'
import { Logo } from '../ui/Logo'

interface NavItem {
  to: string
  label: TranslationKey
  icon: LucideIcon
  end?: boolean
}

const studentNav: NavItem[] = [
  { to: '/student', label: 'nav.overview', icon: LayoutDashboard, end: true },
  { to: '/student/exams', label: 'nav.exams', icon: FileText },
  { to: '/student/results', label: 'nav.results', icon: ChartColumn },
  { to: '/student/mistakes', label: 'nav.mistakes', icon: NotebookPen },
  { to: '/student/profile', label: 'nav.profile', icon: UserRound },
]

const teacherNav: NavItem[] = [
  { to: '/teacher', label: 'nav.overview', icon: LayoutDashboard, end: true },
  { to: '/teacher/exams', label: 'nav.exams', icon: FileText },
  { to: '/teacher/question-bank', label: 'nav.questionBank', icon: Library },
  { to: '/teacher/students', label: 'nav.students', icon: Users },
  { to: '/teacher/results', label: 'nav.results', icon: ChartColumn },
  { to: '/teacher/analytics', label: 'nav.analytics', icon: BarChart3 },
  { to: '/teacher/monitor', label: 'nav.monitor', icon: Activity },
  { to: '/teacher/export', label: 'nav.export', icon: Download },
  { to: '/teacher/settings', label: 'nav.settings', icon: Settings },
]

export function AppShell({ role }: { role: UserRole }) {
  const { t } = useI18n()
  const { profile, signOut } = useAuth()
  const navigate = useNavigate()
  const [drawerOpen, setDrawerOpen] = useState(false)

  const items = role === 'teacher' ? teacherNav : studentNav

  const handleSignOut = async () => {
    await signOut()
    navigate('/')
  }

  useEffect(() => {
    if (!drawerOpen) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDrawerOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = previous
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [drawerOpen])

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[236px_1fr] print:block">
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line bg-paper px-3.5 py-5 lg:flex print:hidden">
        <div className="px-2">
          <Logo />
        </div>

        <p className="mt-7 px-2 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
          {role === 'teacher' ? t('nav.sectionTeacher') : t('nav.sectionStudent')}
        </p>

        <nav className="mt-2 space-y-0.5">
          {items.map((item) => (
            <NavItemLink key={item.to} item={item} />
          ))}
        </nav>

        <div className="mt-auto space-y-3 pt-6">
          <div className="flex items-center gap-2">
            <LanguageToggle className="min-w-0 flex-1 justify-between" />
            <ThemeToggle />
          </div>
          <div className="flex items-center gap-2.5 border-t border-line px-1 pt-3">
            <span className="grid size-8 shrink-0 place-items-center rounded-md border border-line bg-surface font-serif text-[13px] text-ink">
              {initials(profile?.full_name || '?')}
            </span>
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-[13px] font-medium text-ink">
                {profile?.full_name}
              </span>
              <span className="block text-[11px] text-ink-faint">
                {t(role === 'teacher' ? 'role.teacher' : 'role.student')}
              </span>
            </span>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              title={t('common.signOut')}
              className="ml-auto grid size-8 place-items-center rounded-md text-ink-faint transition-colors hover:bg-surface-2 hover:text-ink"
            >
              <LogOut size={15} strokeWidth={1.75} />
              <span className="sr-only">{t('common.signOut')}</span>
            </button>
          </div>
        </div>
      </aside>

      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-paper/95 px-4 backdrop-blur lg:hidden print:hidden">
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="grid size-9 place-items-center rounded-md border border-line-strong bg-surface text-ink"
          aria-label={t('nav.openMenu')}
        >
          <Menu size={17} strokeWidth={1.75} />
        </button>
        <Logo compact />
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <LanguageToggle />
        </div>
      </header>

      {drawerOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label={t('nav.closeMenu')}
            className="absolute inset-0 bg-black/40"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="relative flex h-full w-[270px] flex-col border-r border-line bg-paper px-3.5 py-4">
            <div className="flex items-center justify-between px-2">
              <Logo />
              <ThemeToggle />
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="grid size-8 place-items-center rounded-md text-ink-faint hover:bg-surface-2 hover:text-ink"
                aria-label={t('nav.closeMenu')}
              >
                <X size={17} strokeWidth={1.75} />
              </button>
            </div>

            <p className="mt-6 px-2 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
              {role === 'teacher' ? t('nav.sectionTeacher') : t('nav.sectionStudent')}
            </p>
            <nav className="mt-2 space-y-0.5">
              {items.map((item) => (
                <NavItemLink key={item.to} item={item} onNavigate={() => setDrawerOpen(false)} />
              ))}
            </nav>

            <div className="mt-auto border-t border-line px-1 pt-3">
              <div className="flex items-center gap-2.5">
                <span className="grid size-8 place-items-center rounded-md border border-line bg-surface font-serif text-[13px] text-ink">
                  {initials(profile?.full_name || '?')}
                </span>
                <span className="min-w-0 leading-tight">
                  <span className="block truncate text-[13px] font-medium text-ink">
                    {profile?.full_name}
                  </span>
                  <span className="block text-[11px] text-ink-faint">
                    {t(role === 'teacher' ? 'role.teacher' : 'role.student')}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="ml-auto grid size-8 place-items-center rounded-md text-ink-faint hover:bg-surface-2 hover:text-ink"
                  aria-label={t('common.signOut')}
                >
                  <LogOut size={15} strokeWidth={1.75} />
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <main className="min-w-0">
        <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-10 lg:py-10 print:max-w-none print:px-0 print:py-0">
          <Outlet />
        </div>
      </main>
    </div>
  )
}

function NavItemLink({ item, onNavigate }: { item: NavItem; onNavigate?: () => void }) {
  const { t } = useI18n()
  const Icon = item.icon

  return (
    <NavLink
      to={item.to}
      end={item.end}
      onClick={onNavigate}
      className={({ isActive }) =>
        cn(
          'flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13.5px] font-medium transition-colors',
          isActive
            ? 'bg-surface text-ink shadow-[inset_2px_0_0_var(--color-pine)]'
            : 'text-ink-soft hover:bg-surface-2 hover:text-ink',
        )
      }
    >
      {({ isActive }) => (
        <>
          <Icon
            size={16}
            strokeWidth={1.75}
            className={isActive ? 'text-pine' : 'text-ink-faint'}
          />
          <span className="truncate">{t(item.label)}</span>
        </>
      )}
    </NavLink>
  )
}
