import { Box } from '@mui/material';
import type { SxProps, Theme } from '@mui/material/styles';
import logo from '../logo.svg';

/** The picture of the name Q-Manager on QDN, drawn in lines so that it is sharp in every size. */
export const Logo = ({ size, sx = null }: { size: number; sx?: SxProps<Theme> }) => <Box component="img" src={logo} alt="" draggable={false} sx={[{ width: size, height: size, flexShrink: 0, display: 'block' }, sx] as SxProps<Theme>} />;
