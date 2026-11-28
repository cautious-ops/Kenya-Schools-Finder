import type { SchoolRecord } from '../types';

export function toTitleCase(input: string): string {
  return input
    .toLowerCase()
    .split(/\s+/)
    .map((word) => {
      if (!word) return '';
      if (word === 'a.i.c' || word === 'p.c.e.a' || word === 's.d.a' || word === 'a.c.k') {
        return word.toUpperCase();
      }
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');
}

export function describeCluster(cluster: string): {
  title: string;
  summary: string;
} {
  switch (cluster.toUpperCase()) {
    case 'C1':
      return {
        title: 'National / Top-Tier Senior School (C1)',
        summary:
          'Welcomes learners from across Kenya and offers broad Senior School learning pathways with full academic facilities.',
      };
    case 'C2':
      return {
        title: 'Extra-County Senior School (C2)',
        summary:
          'Admits students from both the host county and neighboring counties, providing established subject streams and co-curricular programs.',
      };
    case 'C3':
      return {
        title: 'County Senior School (C3)',
        summary:
          'Primarily serves families within the home county with structured Senior School pathways and regional admissions.',
      };
    default:
      return {
        title: 'Sub-County Community Senior School (C4)',
        summary:
          'Accessible local Senior School designed primarily for learners living within the immediate sub-county and neighboring wards.',
      };
  }
}

export function describeAccommodation(accommodation: string): {
  label: string;
  explanation: string;
} {
  switch (accommodation.toUpperCase()) {
    case 'BOARDING':
      return {
        label: 'Full Boarding',
        explanation:
          'Students reside at the school in supervised dormitories throughout the academic term.',
      };
    case 'HYBRID':
      return {
        label: 'Day & Boarding',
        explanation:
          'Families may choose between daily commuting from home or residing in school boarding facilities.',
      };
    default:
      return {
        label: 'Day School',
        explanation:
          'Students commute daily from home to attend classes and school activities.',
      };
  }
}

export function describeGender(gender: string): string {
  switch (gender.toUpperCase()) {
    case 'BOYS':
      return 'Boys Only';
    case 'GIRLS':
      return 'Girls Only';
    default:
      return 'Mixed (Boys & Girls)';
  }
}

export function describeSchoolType(schoolType: string, disabilityType?: string): {
  label: string;
  explanation: string;
} {
  const cleanDisability =
    disabilityType && disabilityType !== 'NONE' ? toTitleCase(disabilityType) : '';

  switch (schoolType.toUpperCase()) {
    case 'SNE':
      return {
        label: cleanDisability
          ? `Special Needs Education (${cleanDisability})`
          : 'Special Needs Education',
        explanation:
          'Dedicated specialist educators, adapted learning resources, and supportive facilities tailored for learners with special educational needs.',
      };
    case 'INTEGRATED':
      return {
        label: cleanDisability
          ? `Inclusive & Integrated (${cleanDisability})`
          : 'Inclusive & Integrated Learning',
        explanation:
          'Supports both general learners and students requiring specialized educational accommodations within the same school community.',
      };
    default:
      return {
        label: 'General Senior School',
        explanation:
          'Offers the standard Kenyan Senior Secondary curriculum across approved learning pathways.',
      };
  }
}

export function buildPlainSchoolNarrative(school: SchoolRecord): string {
  const name = toTitleCase(school.schoolName);
  const county = toTitleCase(school.county);
  const subCounty = toTitleCase(school.subCounty);
  const region = toTitleCase(school.region);
  const clusterInfo = describeCluster(school.cluster);
  const accomInfo = describeAccommodation(school.accommodationType);
  const genderLabel = describeGender(school.gender).toLowerCase();
  const typeInfo = describeSchoolType(school.schoolType, school.disabilityType);
  const accomLower = accomInfo.label.toLowerCase();
  const accomDescriptor = accomLower.endsWith('school') ? accomLower : `${accomLower} school`;

  return `${name} is a ${
    school.schoolCategory.toUpperCase() === 'PUBLIC' ? 'public government' : 'registered'
  } ${genderLabel} senior secondary school located in ${subCounty} Sub County, ${county} County (${region} Region). Classified as a ${clusterInfo.title}, it operates as a ${accomDescriptor} offering ${typeInfo.label.toLowerCase()}. Parents, students, and educators can reference exam registration code ${
    school.knecCode
  } for official school selection, transfers, and national assessment records.`;
}
