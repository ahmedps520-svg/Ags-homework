// Subject names, colours and icons.
import { Sigma, BookOpen, FlaskConical, PenLine, BookMarked, Globe2, Monitor, Palette, Dna, Atom } from 'lucide-react';

export const SUBJECTS = {
  math: { en: 'Mathematics', ar: 'الرياضيات', color: '#3B5BDB', icon: Sigma },
  english: { en: 'English', ar: 'اللغة الإنجليزية', color: '#C2410C', icon: BookOpen },
  science: { en: 'Science', ar: 'العلوم', color: '#0E7490', icon: FlaskConical },
  arabic: { en: 'Arabic', ar: 'اللغة العربية', color: '#7E22CE', icon: PenLine },
  islamic: { en: 'Islamic Studies', ar: 'الدراسات الإسلامية', color: '#15803D', icon: BookMarked },
  social: { en: 'Social Studies', ar: 'الدراسات الاجتماعية', color: '#A16207', icon: Globe2 },
  ict: { en: 'ICT', ar: 'الحاسب وتقنية المعلومات', color: '#475569', icon: Monitor },
  art: { en: 'Art', ar: 'التربية الفنية', color: '#DB2777', icon: Palette },
  biology: { en: 'Biology', ar: 'الأحياء', color: '#0F766E', icon: Dna },
  chemistry: { en: 'Chemistry', ar: 'الكيمياء', color: '#0369A1', icon: FlaskConical },
  physics: { en: 'Physics', ar: 'الفيزياء', color: '#4338CA', icon: Atom },
  englit: { en: 'English Literature', ar: 'الأدب الإنجليزي', color: '#C2410C', icon: BookOpen },
};
