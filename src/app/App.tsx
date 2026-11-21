import { useEffect } from 'preact/hooks';
import { brand } from '../config/brand';
import type { PushApi } from '../push/api';
import type { Clock } from '../lib/clock';
import { CreditsScreen } from '../ui/screens/Credits';
import { HomeScreen } from '../ui/screens/Home';
import { LevelScreen } from '../ui/screens/Level';
import { NotFound } from '../ui/screens/NotFound';
import { OnboardingScreen } from '../ui/screens/Onboarding';
import { SessionScreen } from '../ui/screens/Session';
import { SettingsScreen } from '../ui/screens/Settings';
import { VolumeScreen } from '../ui/screens/Volume';
import type { AppContent } from './content';
import { navigate, routes, useRoute, type Route } from './router';
import { StoreGate, StoreProvider, useContent, useStore } from './store';

export function App(props: { clock?: Clock; api?: PushApi; loadContent?: () => Promise<AppContent> }) {
  return (
    <StoreProvider clock={props.clock} api={props.api} loadContent={props.loadContent}>
      <Shell />
    </StoreProvider>
  );
}

const NAV: { href: string; label: string; match: Route['name'][] }[] = [
  { href: routes.home, label: 'Bookshelf', match: ['home', 'volume', 'level'] },
  { href: routes.session, label: 'Today', match: ['session'] },
  { href: routes.settings, label: 'Settings', match: ['settings'] },
  { href: routes.credits, label: 'Credits', match: ['credits'] },
];

function Shell() {
  const route = useRoute();
  const store = useStore();
  const reduced = store.data.profile.reducedMotion;

  useEffect(() => {
    const root = document.documentElement;
    if (reduced) root.dataset.reducedMotion = 'true';
    else delete root.dataset.reducedMotion;
  }, [reduced]);

  return (
    <>
      <header class="topbar">
        <a class="topbar__brand" href={routes.home}>
          {brand.productName}
        </a>
        <nav aria-label="Main">
          <ul class="topbar__nav">
            {NAV.map((n) => (
              <li key={n.href}>
                <a href={n.href} aria-current={n.match.includes(route.name) ? 'page' : undefined}>
                  {n.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <main id="main" class="main">
        <StoreGate>
          <Screen route={route} />
        </StoreGate>
      </main>
    </>
  );
}

function Screen({ route }: { route: Route }) {
  switch (route.name) {
    case 'home':
      return <HomeScreen />;
    case 'start':
      return <Start />;
    case 'onboarding':
      return <OnboardingScreen />;
    case 'session':
      return <SessionScreen />;
    case 'level':
      return <LevelScreen key={route.id} id={route.id} />;
    case 'volume':
      return <VolumeScreen chapterId={route.chapterId} />;
    case 'settings':
      return <SettingsScreen />;
    case 'credits':
      return <CreditsScreen />;
    case 'not-found':
      return <NotFound />;
  }
}

/** #/start: straight into the first level for anyone who has not played it, else the bookshelf. */
function Start() {
  const content = useContent();
  const { levels } = useStore().data;
  const first = content.course.chapters[0]?.levels[0]?.id ?? null;
  useEffect(() => {
    navigate(first && !levels[first] ? routes.level(first) : routes.home, { replace: true });
  }, []);
  return null;
}
