'use client';

/**
 * ما تحتاجه الواجهة عن التنقل داخل المتجر: من أي صفحة جاء الزائر (يغذيه NavigationTracker).
 * يُستعمل لزر الرجوع (هل يوجد سجل داخل المتجر؟) ولزر «رجوع إلى السلة».
 */
let current = '';
let previous = '';

export function recordPath(path: string): void {
  if (path === current) return;
  previous = current;
  current = path;
}

/** الصفحة السابقة بالنسبة إلى `pathname`، أو '' إن كانت هذه أول صفحة (يعمل قبل التسجيل وبعده). */
export const cameFrom = (pathname: string): string => (current === pathname ? previous : current);
