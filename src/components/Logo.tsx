import { Box } from '@mui/material';
import type { SxProps, Theme } from '@mui/material/styles';
// Always in the code: index.html uses the picture, too, and which of the two asked first decided where it went, so two builds of one source differed.
import logo from '../logo.svg?inline';

/** The picture of the name Q-Manager on QDN, drawn in lines so that it is sharp in every size. */
export const Logo = ({ size, sx = null }: { size: number; sx?: SxProps<Theme> }) => <Box component="img" src={logo} alt="" draggable={false} sx={[{ width: size, height: size, flexShrink: 0, display: 'block' }, sx] as SxProps<Theme>} />;
