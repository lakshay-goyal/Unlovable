export type RevisionStorageDriver = 's3' | 'local';

export type RevisionStorageConfiguration = {
  driver: RevisionStorageDriver;
  s3Bucket: string | null;
  s3Prefix: string;
  awsRegion: string;
  localDirectory: string;
};
