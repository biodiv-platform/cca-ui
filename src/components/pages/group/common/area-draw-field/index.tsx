import { Box } from "@chakra-ui/react";
import { mapStyles } from "@static/constants";
import bbox from "@turf/bbox";
import { getMapCenter, stringToFeature } from "@utils/location";
import dynamic from "next/dynamic";
import * as React from "react";
import { useEffect, useMemo, useState } from "react";
import { useController } from "react-hook-form";

import { Field } from "@/components/ui/field";

const NakshaMaplibreDraw: any = dynamic(
  () => import("naksha-components-react").then((mod: any) => mod.NakshaMaplibreDraw),
  {
    ssr: false,
    loading: () => <p>Loading...</p>
  }
);

interface AreaDrawFieldProps {
  label: string;
  name: string;
  hint?: string;
  mb?: number;
  isRequired?: boolean;
  isControlled?: boolean;
  [key: string]: any;
}

export default function AreaDrawField({
  label,
  name,
  hint,
  mb = 4,
  isRequired,
  isControlled,
  ...props
}: AreaDrawFieldProps) {
  const { field, fieldState } = useController({ name });
  const [coordinates, setCoordinates] = useState({});
  const defaultViewState = React.useMemo(() => getMapCenter(2.8), []);

  const defaultFeatures = useMemo(() => stringToFeature(field.value), []);

  const handleOnFeatureChange = (features) => {
    if (!features.length) {
      setCoordinates({});
      return;
    }

    const [minlng, minlat, maxlng, maxlat] = bbox({ type: "FeatureCollection", features });
    setCoordinates({
      ne: [maxlat, minlng],
      se: [minlat, maxlng]
    });
  };

  useEffect(() => {
    field.onChange(coordinates);
  }, [coordinates]);

  useEffect(() => {
    handleOnFeatureChange(defaultFeatures);
  }, []);

  return (
    <Box position="relative" h="22rem" borderRadius="md" overflow="hidden">
      <Field
        required={isRequired}
        invalid={!!fieldState.error}
        errorText={JSON.stringify(fieldState?.error?.message)}
        mb={mb}
        htmlFor={name}
        label={label}
        {...props}
      >
        {hint && <Field color="gray.600" helperText={hint} />}
        <NakshaMaplibreDraw
          defaultViewState={defaultViewState}
          features={defaultFeatures}
          onFeaturesChange={handleOnFeatureChange}
          mapStyles={mapStyles}
        />
      </Field>
    </Box>
  );
}
