import { MANAGER_PERMISSIONS, hasAnyPermission, type ManagerIdentity, type ManagerPermission } from './manager-permissions.ts';

// 실험실 (manager page): features still being tried out, for every staff member to use before they become real ones.
// An experiment is a plain page in public/manager-weve-7519/lab/ shown full screen in a same-origin frame. It reads and
// sends no office data: what someone does there stays in their own browser (localStorage) and links to no site or estimate.

export type LabExperiment = {
  id: string;
  title: string;
  // Served path of the experiment page.
  url: string;
  summary: string;
  tryThis: readonly string[];
  notYet: string;
};

export const LAB_EXPERIMENTS: readonly LabExperiment[] = [
  {
    id: 'interior-design',
    title: '인테리어 디자인 화면 (예시)',
    url: '/manager-weve-7519/lab/interior-design.html',
    summary: '도면 위에 싱크대·가구·기구를 놓고 재질을 바꿔 가며 3D로 보는 새 화면이에요. 본 화면을 만들기 전에 쓰기 편한지 먼저 봐 주세요.',
    tryThis: [
      '왼쪽 서랍의 그림을 끌어다 놓거나, 누르면 알아서 놓여요',
      '가구를 고르고 [ ] 를 누르면 같은 자리에서 다른 모델로, 쉼표와 마침표를 누르면 다른 재질로 바뀌어요',
      '3(눈높이)에서 W A S D로 걸어 보고, L로 저녁 조명을 켜 보세요',
      '위의 + 로 새 안을 만들고 V로 나란히 비교해요',
      '⋯ 에서 작업줄을, ★ 로 즐겨찾기를 내 손에 맞게 바꿔요',
    ],
    notYet: '가구와 기구는 모양을 흉내 낸 예시이고, 실제 제품처럼 생긴 모델은 다음 단계에서 들어가요. 예시 집으로만 쓰고 현장과 연결되지 않아요. 고친 내용은 이 컴퓨터의 이 브라우저에만 남아요.',
  },
  {
    id: 'kitchen-design',
    title: '싱크대 장 설계',
    url: '/manager-weve-7519/lab/kitchen-design.html',
    summary: '실측 도면의 주방에 싱크대를 놓고, 장마다 3D로 보면서 고쳐요. 재질과 제품을 고르면 견적 금액이 바로 바뀌어요.',
    tryThis: [
      '놓을 벽을 고르면 개수대·쿡탑·냉장고 자리가 알아서 놓여요',
      '장을 두 번 누르면 그 장만 3D로 크게 보면서 폭·문·서랍을 고쳐요',
      '재질(G)과 제품(P) 목록을 고치고, 내 장을 만들어 다시 써요',
      'S를 누르면 고객에게 보여 주는 전체 화면 3D가 돼요',
    ],
    notYet: '예시 집 도면으로만 그려요. 현장·견적과 연결되지 않고, 고친 내용은 이 컴퓨터의 이 브라우저에만 남아요.',
  },
];

// Any account that can use the manager page at all sees 실험실: a staff account needs at least one menu permission.
export const LAB_TAB_PERMISSIONS: readonly ManagerPermission[] = MANAGER_PERMISSIONS;

export function canOpenLab(user: ManagerIdentity | null | undefined): boolean {
  return hasAnyPermission(user, LAB_TAB_PERMISSIONS);
}
