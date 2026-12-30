import { describe, expect, it } from 'vitest';
import { appOf, readId } from './ids';

describe('F20 F39: what an old id says', () => {
  it('own files of every earlier version', () => {
    expect(readId('DOCUMENT', 'pub-q-manager-harvest_plan_for_the')).toEqual({ is: 'mine', sealed: false, title: 'harvest plan for the' });
    expect(readId('DOCUMENT', 'pub-q-manager-untitled')).toEqual({ is: 'mine', sealed: false, title: '' });
    expect(readId('DOCUMENT_PRIVATE', 'pvt-q-manager-iFEaPTBMo4')).toEqual({ is: 'mine', sealed: true, title: '' });
    expect(readId('IMAGE_PRIVATE', 'p-q-manager-858-aB3dE5gH7j')).toEqual({ is: 'mine', sealed: true, title: '' });
    expect(readId('IMAGE', 'q-manager-858-aB3dE5gH7j')).toEqual({ is: 'mine', sealed: false, title: '' });
    expect(readId('FILE_PRIVATE', 'q-manager-858-aB3dE5gH7j')).toEqual({ is: 'mine', sealed: true, title: '' });
  });

  it('a private id that still holds the name, with and without the random end', () => {
    expect(readId('DOCUMENT_PRIVATE', 'pvt-q-manager-walk_to_the_pier-iFEaPTBMo4')).toMatchObject({ title: 'walk to the pier' });
    expect(readId('DOCUMENT_PRIVATE', 'pvt-q-manager-harbourmap')).toMatchObject({ title: 'harbourmap' });
  });

  it('files for groups, private and open, new and older', () => {
    expect(readId('DOCUMENT', 'grp-q-manager_0_group_812_aB3dE5gH7j')).toEqual({ is: 'group', group: 812, sealed: true, title: '' });
    expect(readId('DOCUMENT', 'grp-q-manager_1_group_640_aB3dE5gH7j')).toEqual({ is: 'group', group: 640, sealed: false, title: '' });
    expect(readId('IMAGE', 'grp-812-q-manager-old_pier')).toEqual({ is: 'group', group: 812, sealed: true, title: 'old pier' });
    expect(readId('IMAGE', 'gpub-640-q-manager-beds')).toEqual({ is: 'group', group: 640, sealed: false, title: 'beds' });
    expect(readId('DOCUMENT', 'grp-q-manager-858-aB3dE5gH7j')).toEqual({ is: 'group', sealed: true, title: '' });
  });

  it('pictures from Hub’s chat, lists and other apps are no files of Q-Manager', () => {
    expect(readId('IMAGE', 'grp-q-manager_0_group_812_UG8eMGpnOi64')).toEqual({ is: 'nothing' });
    expect(readId('DOCUMENT', 'grp-q-manager_1_group_812_UG8eMGpnOi64')).toEqual({ is: 'nothing' });
    expect(readId('IMAGE', 'grp-q-manager_1_group_general-new_UG8eMGpnOi64')).toEqual({ is: 'nothing' });
    expect(readId('IMAGE', 'q-manager_1_group_812_UG8eMGpnOi64')).toEqual({ is: 'nothing' });
    expect(readId('IMAGE', 'grp-q-manager_0_group_1076_123456789')).toEqual({ is: 'other' });
    expect(readId('DOCUMENT_PRIVATE', 'q-manager-filesystem-v1')).toEqual({ is: 'nothing' });
    expect(readId('DOCUMENT_PRIVATE', 'qmgr-db-backup')).toEqual({ is: 'nothing' });
    expect(readId('VIDEO', 'qtube_vid_harbour_x1')).toEqual({ is: 'other' });
    expect(appOf('qtube_vid_harbour_x1')).toBe('Q-Tube');
    expect(appOf('something')).toBe('');
  });
});
