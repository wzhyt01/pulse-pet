import { ComponentType } from 'react';
import { createRoot } from 'react-dom/client';
import PetWindow from './pet/PetWindow';
import PanelWindow from './panel/PanelWindow';
import ReportWindow from './report/ReportWindow';
import HudWindow from './hud/HudWindow';
import './styles/base.css';

const view = new URLSearchParams(window.location.search).get('win') ?? 'pet';

const VIEWS: Record<string, ComponentType> = {
  panel: PanelWindow,
  report: ReportWindow,
  hud: HudWindow,
  pet: PetWindow,
};
const Root = VIEWS[view] ?? PetWindow;
const container = document.getElementById('root');
if (container) createRoot(container).render(<Root />);
