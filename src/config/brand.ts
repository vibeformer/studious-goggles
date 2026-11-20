/** The single source of every product, host, and course name. Rename here only. */
export const brand = {
  productName: 'Knock & Know',
  shortName: 'Knock&Know',
  tagline: 'The encyclopedia that comes to your door.',
  hostName: 'Mortimer Quill',
  hostTitle: 'the late encyclopedia salesman',
  courseName: 'World Foundations',
  themeColor: '#15121c',
} as const;

export type Brand = typeof brand;
