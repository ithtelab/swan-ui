export const labels = {
  zh: {
    stage: '舞台', open: '可选', selected: '已选', occupied: '已占', clear: '清空',
    keys: '方向键移动，回车或空格选座', empty: '暂无座位，请选择其他场次。',
    sold: '本场已满，请选择其他场次。', disabled: '暂不可选座。',
    full: '已达上限，先取消一座再换座。', left: (n: number) => '还可选 ' + n + ' 座',
  },
  en: {
    stage: 'Stage', open: 'Available', selected: 'Selected', occupied: 'Taken', clear: 'Clear',
    keys: 'Use arrow keys to move and Enter or Space to select', empty: 'No seats listed. Try another performance.',
    sold: 'Sold out. Try another performance.', disabled: 'Seat selection is unavailable.',
    full: 'At the limit. Deselect a seat to switch.', left: (n: number) => n === 1 ? '1 seat left to pick' : n + ' seats left to pick',
  },
  ja: {
    stage: 'ステージ', open: '空席', selected: '選択中', occupied: '予約済み', clear: 'クリア',
    keys: '矢印キーで移動し、Enter またはスペースで選択', empty: '座席がありません。別の公演を選んでください。',
    sold: '満席です。別の公演を選んでください。', disabled: '現在、座席は選択できません。',
    full: '上限に達しました。選択を解除すると別の席を選べます。', left: (n: number) => 'あと ' + n + ' 席選べます',
  },
  ko: {
    stage: '무대', open: '선택 가능', selected: '선택됨', occupied: '예매 완료', clear: '초기화',
    keys: '방향키로 이동하고 Enter 또는 스페이스바로 선택하세요', empty: '좌석이 없습니다. 다른 회차를 선택해 주세요.',
    sold: '매진되었습니다. 다른 회차를 선택해 주세요.', disabled: '지금은 좌석을 선택할 수 없습니다.',
    full: '선택 한도에 도달했습니다. 한 좌석을 해제한 후 변경하세요.', left: (n: number) => n + '석 더 선택 가능',
  },
  tr: {
    stage: 'Sahne', open: 'Boş', selected: 'Seçili', occupied: 'Dolu', clear: 'Temizle',
    keys: 'Ok tuşlarıyla dolaşın, Enter veya boşluk tuşuyla seçin', empty: 'Koltuk yok. Başka bir seans seçin.',
    sold: 'Tüm koltuklar dolu. Başka bir seans seçin.', disabled: 'Koltuk seçimi kapalı.',
    full: 'Sınır doldu. Değiştirmek için önce bir seçimi kaldırın.', left: (n: number) => n + ' koltuk daha seçebilirsiniz',
  },
}
