import { ApiProperty } from '@nestjs/swagger';

class RecommendationImpactDto {
  @ApiProperty() weekLoadBefore!: number;
  @ApiProperty() weekLoadAfter!: number;
  @ApiProperty({ nullable: true }) primaryDayDate!: string | null;
  @ApiProperty({ nullable: true }) primaryDayLoadBefore!: number | null;
  @ApiProperty({ nullable: true }) primaryDayLoadAfter!: number | null;
  @ApiProperty({ nullable: true }) secondaryDayDate!: string | null;
  @ApiProperty({ nullable: true }) secondaryDayLoadBefore!: number | null;
  @ApiProperty({ nullable: true }) secondaryDayLoadAfter!: number | null;
  @ApiProperty() conflictsBefore!: number;
  @ApiProperty() conflictsAfter!: number;
  @ApiProperty() movedMinutes!: number;
  @ApiProperty() freedMinutes!: number;
  @ApiProperty() freeMinutesBefore!: number;
  @ApiProperty() freeMinutesAfter!: number;
}

class RecommendationTaskPreviewDto {
  @ApiProperty() taskId!: string;
  @ApiProperty() title!: string;
  @ApiProperty() priority!: number;
  @ApiProperty() durationMin!: number;
  @ApiProperty({ nullable: true }) currentStart!: string | null;
  @ApiProperty({ nullable: true }) currentEnd!: string | null;
  @ApiProperty({ nullable: true }) proposedStart!: string | null;
  @ApiProperty({ nullable: true }) proposedEnd!: string | null;
}

export class RecommendationResponseDto {
  @ApiProperty() id!: string;
  @ApiProperty() type!: string;
  @ApiProperty() title!: string;
  @ApiProperty() description!: string;
  @ApiProperty({ nullable: true }) reason!: string | null;
  @ApiProperty() priority!: number;
  @ApiProperty({ nullable: true }) targetDate!: string | null;
  @ApiProperty() isApplied!: boolean;
  @ApiProperty() createdAt!: string;
  @ApiProperty({ nullable: true }) appliedAt!: string | null;
  @ApiProperty({ type: RecommendationImpactDto }) impact!: RecommendationImpactDto;
  @ApiProperty({ type: RecommendationTaskPreviewDto, isArray: true }) affectedTasks!: RecommendationTaskPreviewDto[];
}

export class RecommendationListResponseDto {
  @ApiProperty({ type: RecommendationResponseDto, isArray: true }) items!: RecommendationResponseDto[];
}

export class RecommendationApplyResponseDto {
  @ApiProperty({ type: RecommendationResponseDto }) recommendation!: RecommendationResponseDto;
  @ApiProperty() appliedMutations!: number;
  @ApiProperty({ nullable: true }) rollbackSnapshotId!: string | null;
}
