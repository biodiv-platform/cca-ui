import { CheckboxGroup, Image, Input, InputGroup, Skeleton, Stack } from "@chakra-ui/react";
import useUserListFilter from "@components/pages/user/common/use-user-filter";
import { useBatchOnTheFlyTranslate } from "@hooks/use-on-the-fly-translate";
import { getTraitIcon } from "@utils/media";
import useTranslation from "next-translate/useTranslation";
import { useState } from "react";
import { LuSearch } from "react-icons/lu";

import { Checkbox } from "@/components/ui/checkbox";

import FilterStat from "../stat";

export interface FilterCheckboxesProps {
  filterKey;
  label?;
  translateKey?;
  statKey?;
  options;
  skipTitleTranslation?: boolean;
  skipOptionsTranslation?: boolean;
  showStat?: boolean;
  isTaxonFilter?: boolean;
  showSearch?: boolean;
}

export default function FilterCheckboxes({
  filterKey,
  translateKey,
  statKey,
  options,
  showStat = true,
  skipOptionsTranslation,
  showSearch
}: FilterCheckboxesProps) {
  const { filter, addFilter, removeFilter } = useUserListFilter();
  const defaultValue = filter?.[filterKey] ? filter?.[filterKey]?.split(",") : [];
  const { t } = useTranslation();
  const [filteredOptions, setFilteredOptions] = useState(options);
  const { translateText, isTextTranslating } = useBatchOnTheFlyTranslate(
    skipOptionsTranslation ? options.map(({ label, value }) => label || value) : []
  );

  const handleOnChange = (v) => {
    if (v.length > 0) {
      addFilter(filterKey, v.toString());
    } else {
      removeFilter(filterKey);
    }
  };

  const handleOnSearch = (e) => {
    const searchQuery = e?.target?.value.toLowerCase();
    setFilteredOptions(
      options.filter(({ label, value }) => {
        const raw = label || value || "";
        const translated = skipOptionsTranslation ? translateText(raw) : "";
        return (
          raw.toLowerCase().includes(searchQuery) || translated.toLowerCase().includes(searchQuery)
        );
      })
    );
  };

  return (
    <>
      {showSearch && (
        <InputGroup mb={2} startElement={<LuSearch color="gray.300" />} width={"full"}>
          <Input type="text" placeholder={t("common:search")} onChange={handleOnSearch} />
        </InputGroup>
      )}
      <CheckboxGroup
        defaultValue={defaultValue}
        onValueChange={handleOnChange}
        colorPalette={"blue"}
      >
        <Stack>
          {filteredOptions.map(({ label, value, valueIcon }) => (
            <Checkbox mr={4} key={label} value={value} alignItems="baseline">
              {valueIcon && (
                <Image
                  src={getTraitIcon(valueIcon, 20)}
                  boxSize="1.25rem"
                  objectFit="contain"
                  display="inline"
                  verticalAlign="center"
                  marginEnd={1}
                  // ignoreFallback={true}
                />
              )}
              {skipOptionsTranslation ? (
                isTextTranslating(label || value) ? (
                  <Skeleton h="3.5" w="24" display="inline-block" verticalAlign="middle" />
                ) : (
                  translateText(label || value)
                )
              ) : (
                t(translateKey + label)
              )}
              {showStat && <FilterStat statKey={statKey} subStatKey={value || label} />}
            </Checkbox>
          ))}
        </Stack>
      </CheckboxGroup>
    </>
  );
}
