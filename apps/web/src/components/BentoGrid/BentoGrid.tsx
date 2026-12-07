import {
  Activity,
  BadgeCheck,
  BarChart3,
  BookMarked,
  BookOpen,
  Clock,
  Columns2,
  Eye,
  FileCheck2,
  FileCode2,
  FileDown,
  FileSearch,
  Filter,
  Gauge,
  Globe,
  Heart,
  Keyboard,
  Link2,
  MessageCircle,
  MousePointerClick,
  Package,
  Quote,
  RefreshCw,
  Rocket,
  ScanFace,
  SlidersHorizontal,
  Sparkles,
  Users,
  VolumeX,
  Zap,
} from 'lucide-react';
import { useI18n } from '../../locales';
import { CloudKeywordsCard } from './CloudKeywordsCard';
import { HonestStatusCard } from './HonestStatusCard';
import { ProfileBadgeCard } from './ProfileBadgeCard';
import { LangFilterCard } from './LangFilterCard';

export interface BentoGridProps {
  className?: string;
}

export function BentoGrid({ className = '' }: BentoGridProps) {
  const { t } = useI18n();
  const bento = t.bento;
  const v090 = bento.v090Highlights;
  const v080 = bento.v080Highlights;
  const v070 = bento.v070Highlights;
  const v060 = bento.v060Highlights;
  const v050 = bento.v050Highlights;
  const v040 = bento.v040Highlights;
  const v030 = bento.v030Highlights;
  const highlights = bento.v020Highlights;

  const v090Cards = [
    {
      id: 'community-notes-polls',
      icon: <FileCheck2 size={18} aria-hidden="true" />,
      ...v090.communityNotesAndPolls,
    },
    {
      id: 'speed-shortcuts',
      icon: <Gauge size={18} aria-hidden="true" />,
      ...v090.speedAndShortcuts,
    },
    {
      id: 'markdown-vault-export',
      icon: <FileDown size={18} aria-hidden="true" />,
      ...v090.markdownVaultExport,
    },
    {
      id: 'ai-slop-uiclean',
      icon: <SlidersHorizontal size={18} aria-hidden="true" />,
      ...v090.aiSlopAndUiClean,
    },
  ];

  const v080Cards = [
    {
      id: 'native-actions',
      icon: <Heart size={18} aria-hidden="true" />,
      ...v080.nativeActions,
    },
    {
      id: 'continuous-stepping',
      icon: <Keyboard size={18} aria-hidden="true" />,
      ...v080.continuousStepping,
    },
    {
      id: 'article-reader',
      icon: <BookOpen size={18} aria-hidden="true" />,
      ...v080.articleReader,
    },
    {
      id: 'markdown-export',
      icon: <FileCode2 size={18} aria-hidden="true" />,
      ...v080.markdownExport,
    },
  ];

  const v070Cards = [
    {
      id: 'quick-peek',
      icon: <MousePointerClick size={18} aria-hidden="true" />,
      ...v070.quickPeek,
    },
    {
      id: 'sticky-split-theatre',
      icon: <Columns2 size={18} aria-hidden="true" />,
      ...v070.stickySplitTheatre,
    },
    {
      id: 'muscle-memory-shield',
      icon: <VolumeX size={18} aria-hidden="true" />,
      ...v070.muscleMemoryShield,
    },
    {
      id: 'clean-strip-and-ubol',
      icon: <Zap size={18} aria-hidden="true" />,
      ...v070.cleanStripAndUbol,
    },
  ];

  const v060Cards = [
    {
      id: 'post-xray-strip',
      icon: <Gauge size={18} aria-hidden="true" />,
      ...v060.postXRayStrip,
    },
    {
      id: 'top-signal-radar',
      icon: <Rocket size={18} aria-hidden="true" />,
      ...v060.topSignalRadar,
    },
    {
      id: 'forensic-transparency',
      icon: <FileSearch size={18} aria-hidden="true" />,
      ...v060.forensicTransparency,
    },
    {
      id: 'sniper-and-feed-cleaner',
      icon: <Sparkles size={18} aria-hidden="true" />,
      ...v060.sniperAndFeedCleaner,
    },
  ];

  const v050Cards = [
    {
      id: 'xray-hud',
      icon: <Eye size={18} aria-hidden="true" />,
      ...v050.xrayHud,
    },
    {
      id: 'global-impersonation',
      icon: <ScanFace size={18} aria-hidden="true" />,
      ...v050.globalImpersonation,
    },
    {
      id: 'cyber-notebook',
      icon: <BookMarked size={18} aria-hidden="true" />,
      ...v050.cyberNotebook,
    },
    {
      id: 'crowd-verdicts-and-sync',
      icon: <Users size={18} aria-hidden="true" />,
      ...v050.crowdVerdictsAndSync,
    },
  ];

  const v040Cards = [
    {
      id: 'blue-reply-defense',
      icon: <BadgeCheck size={18} aria-hidden="true" />,
      ...v040.blueReplyDefense,
    },
    {
      id: 'card-and-scene',
      icon: <Link2 size={18} aria-hidden="true" />,
      ...v040.cardAndScene,
    },
    {
      id: 'timed-mute',
      icon: <Clock size={18} aria-hidden="true" />,
      ...v040.timedMute,
    },
    {
      id: 'inline-exclude-and-sync',
      icon: <Filter size={18} aria-hidden="true" />,
      ...v040.inlineExcludeAndSync,
    },
  ];

  const v030Cards = [
    {
      id: 'dual-track-freq',
      icon: <Activity size={18} aria-hidden="true" />,
      ...v030.dualTrackFreq,
    },
    {
      id: 'thread-trust',
      icon: <MessageCircle size={18} aria-hidden="true" />,
      ...v030.threadTrust,
    },
    {
      id: 'quote-and-scene',
      icon: <Quote size={18} aria-hidden="true" />,
      ...v030.quoteAndScene,
    },
    {
      id: 'dry-run-triage',
      icon: <SlidersHorizontal size={18} aria-hidden="true" />,
      ...v030.dryRunTriage,
    },
  ];

  const v020Cards = [
    {
      id: 'lang-packs',
      icon: <Globe size={18} aria-hidden="true" />,
      ...highlights.langPacks,
    },
    {
      id: 'rule-packs',
      icon: <Package size={18} aria-hidden="true" />,
      ...highlights.rulePacks,
    },
    {
      id: 'battle-report',
      icon: <BarChart3 size={18} aria-hidden="true" />,
      ...highlights.battleReport,
    },
    {
      id: 'cloud-sync',
      icon: <RefreshCw size={18} aria-hidden="true" />,
      ...highlights.cloudSync,
    },
  ];

  return (
    <div className={`bento-container ${className}`} data-testid="bento-container">
      <div className="m5-section-header">
        <span className="m5-badge">{bento.badge}</span>
        <h2 className="m5-title">{bento.title}</h2>
        <p className="m5-desc">{bento.sub}</p>
      </div>

      <div className="bento-grid">
        <CloudKeywordsCard />
        <HonestStatusCard />
        <ProfileBadgeCard />
        <LangFilterCard />
      </div>

      <div
        className="bento-highlights-section"
        data-testid="bento-v090-highlights"
      >
        <div className="bento-highlights-header">
          <span className="m5-badge">{v090.badge}</span>
          <h3 className="bento-highlights-title">{v090.title}</h3>
        </div>

        <div className="bento-highlights-grid">
          {v090Cards.map((card) => (
            <article
              key={card.id}
              className="bento-highlight-card"
              data-testid={`bento-highlight-${card.id}`}
            >
              <div className="bento-highlight-top">
                <span className="bento-highlight-icon">{card.icon}</span>
                <span className="bento-highlight-tag">{card.tag}</span>
              </div>
              <h4 className="bento-highlight-card-title">{card.title}</h4>
              <p className="bento-highlight-card-desc">{card.desc}</p>
            </article>
          ))}
        </div>
      </div>

      <div
        className="bento-highlights-section"
        data-testid="bento-v080-highlights"
      >
        <div className="bento-highlights-header">
          <span className="m5-badge">{v080.badge}</span>
          <h3 className="bento-highlights-title">{v080.title}</h3>
        </div>

        <div className="bento-highlights-grid">
          {v080Cards.map((card) => (
            <article
              key={card.id}
              className="bento-highlight-card"
              data-testid={`bento-highlight-${card.id}`}
            >
              <div className="bento-highlight-top">
                <span className="bento-highlight-icon">{card.icon}</span>
                <span className="bento-highlight-tag">{card.tag}</span>
              </div>
              <h4 className="bento-highlight-card-title">{card.title}</h4>
              <p className="bento-highlight-card-desc">{card.desc}</p>
            </article>
          ))}
        </div>
      </div>

      <div
        className="bento-highlights-section"
        data-testid="bento-v070-highlights"
      >
        <div className="bento-highlights-header">
          <span className="m5-badge">{v070.badge}</span>
          <h3 className="bento-highlights-title">{v070.title}</h3>
        </div>

        <div className="bento-highlights-grid">
          {v070Cards.map((card) => (
            <article
              key={card.id}
              className="bento-highlight-card"
              data-testid={`bento-highlight-${card.id}`}
            >
              <div className="bento-highlight-top">
                <span className="bento-highlight-icon">{card.icon}</span>
                <span className="bento-highlight-tag">{card.tag}</span>
              </div>
              <h4 className="bento-highlight-card-title">{card.title}</h4>
              <p className="bento-highlight-card-desc">{card.desc}</p>
            </article>
          ))}
        </div>
      </div>

      <div
        className="bento-highlights-section"
        data-testid="bento-v060-highlights"
      >
        <div className="bento-highlights-header">
          <span className="m5-badge">{v060.badge}</span>
          <h3 className="bento-highlights-title">{v060.title}</h3>
        </div>

        <div className="bento-highlights-grid">
          {v060Cards.map((card) => (
            <article
              key={card.id}
              className="bento-highlight-card"
              data-testid={`bento-highlight-${card.id}`}
            >
              <div className="bento-highlight-top">
                <span className="bento-highlight-icon">{card.icon}</span>
                <span className="bento-highlight-tag">{card.tag}</span>
              </div>
              <h4 className="bento-highlight-card-title">{card.title}</h4>
              <p className="bento-highlight-card-desc">{card.desc}</p>
            </article>
          ))}
        </div>
      </div>

      <div
        className="bento-highlights-section"
        data-testid="bento-v050-highlights"
      >
        <div className="bento-highlights-header">
          <span className="m5-badge">{v050.badge}</span>
          <h3 className="bento-highlights-title">{v050.title}</h3>
        </div>

        <div className="bento-highlights-grid">
          {v050Cards.map((card) => (
            <article
              key={card.id}
              className="bento-highlight-card"
              data-testid={`bento-highlight-${card.id}`}
            >
              <div className="bento-highlight-top">
                <span className="bento-highlight-icon">{card.icon}</span>
                <span className="bento-highlight-tag">{card.tag}</span>
              </div>
              <h4 className="bento-highlight-card-title">{card.title}</h4>
              <p className="bento-highlight-card-desc">{card.desc}</p>
            </article>
          ))}
        </div>
      </div>

      <div
        className="bento-highlights-section"
        data-testid="bento-v040-highlights"
      >
        <div className="bento-highlights-header">
          <span className="m5-badge">{v040.badge}</span>
          <h3 className="bento-highlights-title">{v040.title}</h3>
        </div>

        <div className="bento-highlights-grid">
          {v040Cards.map((card) => (
            <article
              key={card.id}
              className="bento-highlight-card"
              data-testid={`bento-highlight-${card.id}`}
            >
              <div className="bento-highlight-top">
                <span className="bento-highlight-icon">{card.icon}</span>
                <span className="bento-highlight-tag">{card.tag}</span>
              </div>
              <h4 className="bento-highlight-card-title">{card.title}</h4>
              <p className="bento-highlight-card-desc">{card.desc}</p>
            </article>
          ))}
        </div>
      </div>

      <div
        className="bento-highlights-section"
        data-testid="bento-v030-highlights"
      >
        <div className="bento-highlights-header">
          <span className="m5-badge">{v030.badge}</span>
          <h3 className="bento-highlights-title">{v030.title}</h3>
        </div>

        <div className="bento-highlights-grid">
          {v030Cards.map((card) => (
            <article
              key={card.id}
              className="bento-highlight-card"
              data-testid={`bento-highlight-${card.id}`}
            >
              <div className="bento-highlight-top">
                <span className="bento-highlight-icon">{card.icon}</span>
                <span className="bento-highlight-tag">{card.tag}</span>
              </div>
              <h4 className="bento-highlight-card-title">{card.title}</h4>
              <p className="bento-highlight-card-desc">{card.desc}</p>
            </article>
          ))}
        </div>
      </div>

      <div
        className="bento-highlights-section"
        data-testid="bento-v020-highlights"
      >
        <div className="bento-highlights-header">
          <span className="m5-badge">{highlights.badge}</span>
          <h3 className="bento-highlights-title">{highlights.title}</h3>
        </div>

        <div className="bento-highlights-grid">
          {v020Cards.map((card) => (
            <article
              key={card.id}
              className="bento-highlight-card"
              data-testid={`bento-highlight-${card.id}`}
            >
              <div className="bento-highlight-top">
                <span className="bento-highlight-icon">{card.icon}</span>
                <span className="bento-highlight-tag">{card.tag}</span>
              </div>
              <h4 className="bento-highlight-card-title">{card.title}</h4>
              <p className="bento-highlight-card-desc">{card.desc}</p>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}
